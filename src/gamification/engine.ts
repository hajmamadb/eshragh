import {
  computeUserPointBalances,
  extractUserFacts,
  SERVICE_PATH_LIFECYCLE_LABELS,
  TRUST_TIER_META,
} from './field-catalog';
import { evaluateRuleGroup, summarizeFailedReasons } from './rule-engine';
import {
  AdminSimulationResult,
  BadgeEligibilityExplanation,
  GamificationAnalyticsSummary,
  GamificationAuditLog,
  GamificationCampaign,
  GamificationDatabaseSnapshot,
  GamificationEventLog,
  GamificationFraudAlert,
  GamificationLevel,
  GamificationRule,
  OrgMembershipVerificationStatus,
  PointLedgerEntry,
  RewardAction,
  RewardGrantStatus,
  RuleDryRunReport,
  RuleDryRunUserResult,
  ServicePathLifecycleState,
  SkillProficiencyLevel,
  SkillVerificationMethod,
  TrustTier,
  UserBadgeGrant,
  UserFeedbackRecord,
  UserGamificationProfile,
  UserPathProgress,
  UserServicePathRecord,
} from './types';

// ============================================================================
// Gamification Core Orchestrator (6 Integrated Engines)
// 1. Progression Engine (Paths, Chapters, Branching, Fast-Track)
// 2. Mission Engine (Weighted, Mandatory/Optional, Approvals)
// 3. Badge Engine (Role vs Skill, Self-Declared vs Verified, Approval/Revoke)
// 4. Points & Levels Engine (Behavioral Currencies, Trust Guard, Caps, Reversal)
// 5. Collaboration & Feedback Engine (Anti-Fraud Feedback + 5-Stage Collab)
// 6. Service Path Engine (8 Strictly Independent Lifecycle States)
// + Interactive Dry-Run / Commit Admin Simulation Workbench
// ============================================================================

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function isWithinSchedule(
  publishAt: string | null | undefined,
  expireAt: string | null | undefined,
  nowMs: number
): boolean {
  if (publishAt) {
    const p = new Date(publishAt).getTime();
    if (Number.isFinite(p) && nowMs < p) return false;
  }
  if (expireAt) {
    const e = new Date(expireAt).getTime();
    if (Number.isFinite(e) && nowMs > e) return false;
  }
  return true;
}

function isEntityPublishedActive(
  status: string,
  publishAt: string | null | undefined,
  expireAt: string | null | undefined,
  nowMs: number
): boolean {
  if (status === 'active') return isWithinSchedule(publishAt, expireAt, nowMs);
  if (status === 'scheduled') return isWithinSchedule(publishAt, expireAt, nowMs);
  return false;
}

// ----------------------------------------------------------------------------
// Audience Engine
// ----------------------------------------------------------------------------
export function matchesAudience(
  audienceId: string | null | undefined,
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  facts?: Record<string, unknown>
): boolean {
  if (!audienceId) return true;
  const segment = state.audiences.find((a) => a.id === audienceId || a.code === audienceId);
  if (!segment || !segment.isActive) return true;
  const resolvedFacts = facts || extractUserFacts(profile, state);
  return evaluateRuleGroup(segment.conditionTree, resolvedFacts).passed;
}

// ----------------------------------------------------------------------------
// Anti-Fraud & Trust Enforcement Layer
// ----------------------------------------------------------------------------
export function isTrustTierEligibleForPointType(
  pointTypeId: string,
  trustTier: TrustTier,
  sourceType: PointLedgerEntry['sourceType'],
  state: GamificationDatabaseSnapshot
): { allowed: boolean; reason?: string } {
  if (sourceType === 'manual') return { allowed: true };
  const pt = state.pointTypes.find((p) => p.id === pointTypeId || p.code === pointTypeId);
  if (!pt) return { allowed: false, reason: 'نوع امتیاز یافت نشد.' };
  if (!pt.isActive) return { allowed: false, reason: 'این نوع امتیاز غیرفعال است.' };

  if (pt.trustProtected) {
    const tierLevel = TRUST_TIER_META[trustTier]?.level || 1;
    if (tierLevel < 3) {
      return {
        allowed: false,
        reason: `امتیاز «${pt.title}» محافظت‌شده است و صرفاً از طریق رویدادهای تأییدشده یا نتیجه واقعی قابل کسب است.`,
      };
    }
  }
  return { allowed: true };
}

function checkPointTypeCaps(
  userId: string,
  pointTypeId: string,
  amount: number,
  state: GamificationDatabaseSnapshot,
  nowMs: number
): { allowed: boolean; adjustedAmount: number; cappedReason?: string } {
  const pt = state.pointTypes.find((p) => p.id === pointTypeId || p.code === pointTypeId);
  if (!pt) return { allowed: false, adjustedAmount: 0, cappedReason: 'نوع امتیاز نامعتبر است.' };
  if (amount <= 0) return { allowed: true, adjustedAmount: amount };

  const dayAgo = nowMs - 24 * 60 * 60 * 1000;
  const weekAgo = nowMs - 7 * 24 * 60 * 60 * 1000;

  let dailySum = 0;
  let weeklySum = 0;

  for (const entry of state.pointLedger) {
    if (entry.userId !== userId || entry.pointTypeId !== pt.id) continue;
    if (entry.status !== 'active' || entry.amount <= 0) continue;
    const t = new Date(entry.createdAt).getTime();
    if (t >= dayAgo) dailySum += entry.amount;
    if (t >= weekAgo) weeklySum += entry.amount;
  }

  let allowedAmount = amount;
  if (pt.dailyCap !== null && pt.dailyCap > 0) {
    const remDay = Math.max(0, pt.dailyCap - dailySum);
    if (remDay === 0) {
      return {
        allowed: false,
        adjustedAmount: 0,
        cappedReason: `سقف روزانه «${pt.title}» (${pt.dailyCap}) تکمیل شده است.`,
      };
    }
    allowedAmount = Math.min(allowedAmount, remDay);
  }

  if (pt.weeklyCap !== null && pt.weeklyCap > 0) {
    const remWeek = Math.max(0, pt.weeklyCap - weeklySum);
    if (remWeek === 0) {
      return {
        allowed: false,
        adjustedAmount: 0,
        cappedReason: `سقف هفتگی «${pt.title}» (${pt.weeklyCap}) تکمیل شده است.`,
      };
    }
    allowedAmount = Math.min(allowedAmount, remWeek);
  }

  return { allowed: allowedAmount > 0, adjustedAmount: allowedAmount };
}

function detectEventAnomalies(
  userId: string,
  eventType: string,
  payload: Record<string, unknown>,
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  nowMs: number
): GamificationFraudAlert | null {
  // 1. Self-interaction check
  const counterpartyId = String(
    payload.counterpartyUserId || payload.peerUserId || payload.toUserId || ''
  ).trim();
  if (counterpartyId && counterpartyId === userId) {
    return {
      id: makeId('fraud'),
      userId,
      userFullName: profile.fullName,
      severity: 'high',
      category: 'self_interaction',
      message: `تلاش برای ثبت رویداد «${eventType}» با حساب کاربری خود عضو شناسایی و مسدود شد.`,
      resolved: false,
      createdAt: new Date(nowMs).toISOString(),
    };
  }

  // 2. Rapid burst repetition check (> 8 identical events in 5 minutes)
  const fiveMinAgo = nowMs - 5 * 60 * 1000;
  const recentSameCount = state.eventLog.filter(
    (e) =>
      e.userId === userId &&
      e.eventType === eventType &&
      new Date(e.processedAt).getTime() >= fiveMinAgo
  ).length;

  if (recentSameCount >= 8) {
    return {
      id: makeId('fraud'),
      userId,
      userFullName: profile.fullName,
      severity: 'medium',
      category: 'rapid_repetition',
      message: `تکرار غیرطبیعی رویداد «${eventType}» (${recentSameCount + 1} بار در ۵ دقیقه اخیر) تشخیص داده شد.`,
      resolved: false,
      createdAt: new Date(nowMs).toISOString(),
    };
  }

  // 3. Feedback quality & reciprocal point-farming guard
  if (eventType === 'FeedbackSubmitted') {
    const text = String(payload.text || '').trim();
    if (text.length > 0 && text.length < 15) {
      return {
        id: makeId('fraud'),
        userId,
        userFullName: profile.fullName,
        severity: 'medium',
        category: 'invalid_feedback',
        message: 'بازخورد ارسالی بسیار کوتاه/صوری بود و به عنوان بازخورد معتبر محاسبه نشد.',
        resolved: false,
        createdAt: new Date(nowMs).toISOString(),
      };
    }
    if (counterpartyId) {
      const hourAgo = nowMs - 60 * 60 * 1000;
      const reciprocalCount = state.eventLog.filter(
        (e) =>
          e.eventType === 'FeedbackSubmitted' &&
          new Date(e.processedAt).getTime() >= hourAgo &&
          ((e.userId === userId && String(e.payload.toUserId) === counterpartyId) ||
            (e.userId === counterpartyId && String(e.payload.toUserId) === userId))
      ).length;
      if (reciprocalCount >= 3) {
        return {
          id: makeId('fraud'),
          userId,
          userFullName: profile.fullName,
          severity: 'high',
          category: 'reciprocal_farming',
          message: 'الگوی تبادل امتیاز/بازخورد ساختگی متقابل بین دو حساب در بازه کوتاه شناسایی و مسدود شد.',
          resolved: false,
          createdAt: new Date(nowMs).toISOString(),
        };
      }
    }
  }

  // 4. Unverified referral warning
  if (eventType === 'MemberReferred' && payload.referredIdentityVerified === false) {
    return {
      id: makeId('fraud'),
      userId,
      userFullName: profile.fullName,
      severity: 'low',
      category: 'unverified_referral',
      message: 'معرفی عضو جدید بدون احراز هویت فرد دعوت‌شده؛ تا زمان احراز امتیاز کامل تعلق نمی‌گیرد.',
      resolved: false,
      createdAt: new Date(nowMs).toISOString(),
    };
  }

  // 5. Unilateral collaboration/service warning
  if (
    (eventType === 'ServiceOffered' ||
      eventType === 'CollaborationRequested' ||
      eventType === 'CollaborationCompleted') &&
    payload.counterpartyConfirmed === false
  ) {
    return {
      id: makeId('fraud'),
      userId,
      userFullName: profile.fullName,
      severity: 'low',
      category: 'unilateral_service',
      message: 'درخواست یا گزارش یک‌طرفه همکاری بدون تأیید متقابل طرف مقابل ثبت شد؛ دستاورد نهایی پس از تأیید دوطرفه صادر می‌شود.',
      resolved: false,
      createdAt: new Date(nowMs).toISOString(),
    };
  }

  return null;
}

// ----------------------------------------------------------------------------
// Audit Helper
// ----------------------------------------------------------------------------
export function appendAuditLog(
  state: GamificationDatabaseSnapshot,
  entry: Omit<GamificationAuditLog, 'id' | 'createdAt'>
): GamificationAuditLog {
  const created: GamificationAuditLog = {
    ...entry,
    id: makeId('audit'),
    createdAt: new Date().toISOString(),
  };
  state.auditLogs.unshift(created);
  if (state.auditLogs.length > 600) {
    state.auditLogs.length = 600;
  }
  return created;
}

function getActiveCampaignMultiplier(
  campaignId: string | null | undefined,
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  nowMs: number
): number {
  if (!campaignId) return 1;
  const campaign = state.campaigns.find((c) => c.id === campaignId);
  if (!campaign) return 1;
  if (!isEntityPublishedActive(campaign.status, campaign.startAt, campaign.endAt, nowMs)) {
    return 1;
  }
  if (!matchesAudience(campaign.audienceId, profile, state)) return 1;
  return Math.max(1, campaign.bonusMultiplier || 1);
}

// ----------------------------------------------------------------------------
// Reward Engine (Idempotent Multi-Reward Dispatch)
// ----------------------------------------------------------------------------
export function executeRewardActions(params: {
  actions: RewardAction[];
  profile: UserGamificationProfile;
  state: GamificationDatabaseSnapshot;
  trustTier: TrustTier;
  sourceType: PointLedgerEntry['sourceType'];
  sourceId: string;
  ruleId?: string;
  ruleVersion?: number;
  eventId?: string;
  idempotencyPrefix: string;
  reason: string;
  actor: string;
  campaignId?: string | null;
  targetSkillId?: string;
  targetSkillTitle?: string;
  nowMs?: number;
}): string[] {
  const {
    actions,
    profile,
    state,
    trustTier,
    sourceType,
    sourceId,
    ruleId,
    ruleVersion,
    eventId,
    idempotencyPrefix,
    reason,
    actor,
    campaignId,
    targetSkillId,
    targetSkillTitle,
  } = params;
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const summaries: string[] = [];
  const multiplier = getActiveCampaignMultiplier(campaignId, profile, state, nowMs);

  for (let i = 0; i < actions.length; i++) {
    const action = actions[i];
    const actionKey = `${idempotencyPrefix}::act_${i}_${action.type}_${action.pointTypeId || action.badgeId || action.missionId || action.capabilityKey || action.specialTitle || 'x'}_${targetSkillId || 'global'}`;

    if (
      action.type === 'award_points' ||
      action.type === 'contribution_credit' ||
      action.type === 'collective_reward'
    ) {
      const targetPointTypeId =
        action.pointTypeId ||
        (action.type === 'collective_reward'
          ? 'point_collective'
          : action.type === 'contribution_credit'
          ? 'point_participation'
          : 'point_progress');

      const rawAmount = Math.round((action.amount || 0) * multiplier);
      if (rawAmount === 0) continue;

      if (state.pointLedger.some((l) => l.idempotencyKey === actionKey)) continue;

      const trustCheck = isTrustTierEligibleForPointType(
        targetPointTypeId,
        trustTier,
        sourceType,
        state
      );
      if (!trustCheck.allowed) {
        state.fraudAlerts.unshift({
          id: makeId('fraud'),
          userId: profile.userId,
          userFullName: profile.fullName,
          severity: 'medium',
          category: 'trust_violation',
          message: trustCheck.reason || 'نقض سیاست امتیاز اعتبار اجتماعی',
          eventId,
          resolved: false,
          createdAt: nowIso,
        });
        continue;
      }

      const capCheck = checkPointTypeCaps(profile.userId, targetPointTypeId, rawAmount, state, nowMs);
      if (!capCheck.allowed) {
        state.fraudAlerts.unshift({
          id: makeId('fraud'),
          userId: profile.userId,
          userFullName: profile.fullName,
          severity: 'low',
          category: 'cap_exceeded',
          message: capCheck.cappedReason || 'سقف دریافت امتیاز تکمیل شد.',
          eventId,
          resolved: false,
          createdAt: nowIso,
        });
        continue;
      }

      const pt = state.pointTypes.find(
        (p) => p.id === targetPointTypeId || p.code === targetPointTypeId
      );
      const entry: PointLedgerEntry = {
        id: makeId('led'),
        userId: profile.userId,
        pointTypeId: pt ? pt.id : targetPointTypeId,
        amount: capCheck.adjustedAmount,
        entryType: sourceType === 'manual' ? 'manual_adjust' : 'credit',
        status: 'active',
        reason: action.note || reason,
        sourceType,
        sourceId,
        ruleId,
        ruleVersion,
        eventId,
        idempotencyKey: actionKey,
        createdBy: actor,
        createdAt: nowIso,
      };
      state.pointLedger.unshift(entry);
      summaries.push(`+${capCheck.adjustedAmount} ${pt?.title || targetPointTypeId}`);
      appendAuditLog(state, {
        actor,
        action: 'reward_granted',
        entityType: 'point_ledger',
        entityId: entry.id,
        targetUserId: profile.userId,
        summary: `اعطای ${capCheck.adjustedAmount} ${pt?.title || targetPointTypeId} به ${profile.fullName} (${reason})`,
      });
    } else if (action.type === 'grant_badge' && action.badgeId) {
      const badge = state.badges.find((b) => b.id === action.badgeId || b.code === action.badgeId);
      if (!badge || badge.status === 'inactive' || badge.status === 'archived') continue;

      const resolvedSkillId = action.targetSkillId || targetSkillId;

      const existing = state.userBadges.find(
        (ub) =>
          ub.userId === profile.userId &&
          ub.badgeId === badge.id &&
          (resolvedSkillId ? ub.targetSkillId === resolvedSkillId : true) &&
          (ub.status === 'active' || ub.idempotencyKey === actionKey)
      );
      if (existing) continue;

      const activeUserBadgeIds = new Set(
        state.userBadges
          .filter((ub) => ub.userId === profile.userId && ub.status === 'active')
          .map((ub) => ub.badgeId)
      );
      if (!badge.prerequisiteBadgeIds.every((pid) => activeUserBadgeIds.has(pid))) continue;

      const expiresAt =
        !badge.isPermanent && badge.validDays && badge.validDays > 0
          ? new Date(nowMs + badge.validDays * 86400000).toISOString()
          : null;

      const requiresApproval = badge.issuanceMode === 'admin_approval' && sourceType !== 'manual';

      const grant: UserBadgeGrant = {
        id: makeId('ubdg'),
        userId: profile.userId,
        badgeId: badge.id,
        targetSkillId: resolvedSkillId,
        targetSkillTitle,
        stageNumber: 1,
        status: requiresApproval ? 'suspended' : 'active',
        approvalState: requiresApproval ? 'pending_approval' : 'approved',
        grantedAt: nowIso,
        expiresAt,
        ruleId,
        ruleVersion,
        eventId,
        idempotencyKey: actionKey,
        reason: action.note || reason,
        grantedBy: actor,
      };
      state.userBadges.unshift(grant);
      const badgeLabel = targetSkillTitle
        ? `نشان «${badge.title}: ${targetSkillTitle}»`
        : `نشان «${badge.title}»`;
      summaries.push(requiresApproval ? `${badgeLabel} (در انتظار تأیید مدیر)` : badgeLabel);
      appendAuditLog(state, {
        actor,
        action: 'reward_granted',
        entityType: 'user_badge',
        entityId: grant.id,
        targetUserId: profile.userId,
        summary: `صدور ${badgeLabel} برای ${profile.fullName}`,
      });

      if (!requiresApproval && badge.attachedRewards.length > 0) {
        const sub = executeRewardActions({
          actions: badge.attachedRewards,
          profile,
          state,
          trustTier,
          sourceType: 'badge',
          sourceId: badge.id,
          ruleId,
          ruleVersion,
          eventId,
          idempotencyPrefix: `${actionKey}::badge_attached`,
          reason: `پاداش همراه ${badgeLabel}`,
          actor,
          campaignId: badge.campaignId,
          nowMs,
        });
        summaries.push(...sub);
      }
    } else if (action.type === 'promote_level' && action.levelId) {
      const targetLevel = state.levels.find((l) => l.id === action.levelId && l.isActive);
      if (targetLevel && profile.currentLevelId !== targetLevel.id) {
        profile.currentLevelId = targetLevel.id;
        summaries.push(`ارتقا به سطح «${targetLevel.title}»`);
      }
    } else if (action.type === 'unlock_mission' && action.missionId) {
      if (!profile.unlockedMissionIds.includes(action.missionId)) {
        profile.unlockedMissionIds.push(action.missionId);
        const m = state.missions.find((ms) => ms.id === action.missionId);
        summaries.push(`باز شدن مأموریت «${m?.displayTitle || action.missionId}»`);
      }
    } else if (action.type === 'grant_capability' && (action.capabilityLabel || action.capabilityKey)) {
      const cap = action.capabilityLabel || action.capabilityKey || '';
      if (cap && !profile.unlockedCapabilities.includes(cap)) {
        profile.unlockedCapabilities.push(cap);
        summaries.push(`دسترسی «${cap}»`);
      }
    } else if (action.type === 'grant_title' && action.specialTitle) {
      if (!profile.specialTitles.includes(action.specialTitle)) {
        profile.specialTitles.push(action.specialTitle);
        summaries.push(`عنوان ویژه «${action.specialTitle}»`);
      }
    } else if (action.type === 'event_invitation' && action.eventInvitationTitle) {
      if (!profile.eventInvitations.includes(action.eventInvitationTitle)) {
        profile.eventInvitations.push(action.eventInvitationTitle);
        summaries.push(`دعوت‌نامه «${action.eventInvitationTitle}»`);
      }
    }
  }

  return summaries;
}

// ----------------------------------------------------------------------------
// Level Engine (Behavioral Progress Only — Independent of Skill & Identity)
// ----------------------------------------------------------------------------
export function recalculateUserLevel(
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot
): GamificationLevel | null {
  const balances = computeUserPointBalances(profile.userId, state);
  const facts = extractUserFacts(profile, state);
  const activeBadgeIds = new Set(
    state.userBadges
      .filter((ub) => ub.userId === profile.userId && ub.status === 'active')
      .map((ub) => ub.badgeId)
  );

  const activeLevels = state.levels
    .filter((l) => l.isActive)
    .sort((a, b) => a.rank - b.rank);

  let highestQualified: GamificationLevel | null = null;
  const qualifiedLevelIds = new Set<string>();

  for (const level of activeLevels) {
    const pts = balances.byId[level.pointTypeId] ?? balances.byCode[level.pointTypeId] ?? 0;
    if (pts < level.minPoints) continue;
    if (level.prerequisiteLevelId && !qualifiedLevelIds.has(level.prerequisiteLevelId)) continue;
    if (!level.prerequisiteBadgeIds.every((bid) => activeBadgeIds.has(bid))) continue;
    if (level.extraConditionTree && level.extraConditionTree.children.length > 0) {
      if (!evaluateRuleGroup(level.extraConditionTree, facts).passed) continue;
    }

    qualifiedLevelIds.add(level.id);
    highestQualified = level;
  }

  profile.currentLevelId = highestQualified ? highestQualified.id : activeLevels[0]?.id || null;
  if (highestQualified) {
    for (const cap of highestQualified.capabilities) {
      if (!profile.unlockedCapabilities.includes(cap)) {
        profile.unlockedCapabilities.push(cap);
      }
    }
  }
  return highestQualified;
}

// ----------------------------------------------------------------------------
// Mission Engine (Steps, Mandatory/Optional, Weights, Admin Approval Gate)
// ----------------------------------------------------------------------------
export function evaluateMissionsForUser(
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  trustTier: TrustTier,
  eventId?: string,
  nowMs = Date.now()
): string[] {
  const grantsSummary: string[] = [];
  const facts = extractUserFacts(profile, state);
  const nowIso = new Date(nowMs).toISOString();

  const completedMissionIds = new Set(
    state.userMissions
      .filter((um) => um.userId === profile.userId && um.status === 'completed')
      .map((um) => um.missionId)
  );

  for (const mission of state.missions) {
    if (!isEntityPublishedActive(mission.status, mission.startAt, mission.endAt, nowMs)) {
      continue;
    }

    let progress = state.userMissions.find(
      (um) => um.userId === profile.userId && um.missionId === mission.id
    );

    const audienceOk = matchesAudience(mission.audienceId, profile, state, facts);
    const prereqsOk = mission.prerequisiteMissionIds.every((pid) => completedMissionIds.has(pid));
    const startOk =
      !mission.startConditionTree ||
      mission.startConditionTree.children.length === 0 ||
      evaluateRuleGroup(mission.startConditionTree, facts).passed;

    if (!audienceOk || !prereqsOk || !startOk) {
      if (!progress) {
        state.userMissions.push({
          id: makeId('ums'),
          userId: profile.userId,
          missionId: mission.id,
          status: 'locked',
          completedStepIds: [],
          completionCount: 0,
          progressPercent: 0,
          startedAt: null,
          completedAt: null,
          lastUpdatedAt: nowIso,
        });
      }
      continue;
    }

    if (!progress) {
      progress = {
        id: makeId('ums'),
        userId: profile.userId,
        missionId: mission.id,
        status: 'available',
        completedStepIds: [],
        completionCount: 0,
        progressPercent: 0,
        startedAt: null,
        completedAt: null,
        lastUpdatedAt: nowIso,
      };
      state.userMissions.push(progress);
    }

    if (progress.status === 'completed' && progress.completionCount >= mission.maxCompletions) {
      continue;
    }
    if (progress.status === 'pending_approval') {
      continue;
    }

    const orderedSteps = [...mission.steps].sort((a, b) => a.order - b.order);
    let newlyCompletedAnyStep = false;

    for (const step of orderedSteps) {
      if (progress.completedStepIds.includes(step.id)) continue;
      if (evaluateRuleGroup(step.conditionTree, facts).passed) {
        progress.completedStepIds.push(step.id);
        newlyCompletedAnyStep = true;
        if (!progress.startedAt) progress.startedAt = nowIso;

        if (step.stepRewards.length > 0) {
          const stepSummaries = executeRewardActions({
            actions: step.stepRewards,
            profile,
            state,
            trustTier,
            sourceType: 'mission',
            sourceId: mission.id,
            eventId,
            idempotencyPrefix: `mission_step::${mission.id}::${step.id}::c${progress.completionCount}::${profile.userId}`,
            reason: `تکمیل مرحله «${step.title}» از مأموریت «${mission.displayTitle}»`,
            actor: 'موتور مأموریت‌ها',
            campaignId: mission.campaignId,
            nowMs,
          });
          grantsSummary.push(...stepSummaries);
        }
      }
    }

    const totalSteps = orderedSteps.length;
    const allStepsDone = totalSteps > 0 ? progress.completedStepIds.length >= totalSteps : true;
    const completionCondDone =
      !mission.completionConditionTree ||
      mission.completionConditionTree.children.length === 0 ||
      evaluateRuleGroup(mission.completionConditionTree, facts).passed;

    if (totalSteps > 0) {
      progress.progressPercent = Math.round((progress.completedStepIds.length / totalSteps) * 100);
    } else {
      progress.progressPercent = completionCondDone ? 100 : 0;
    }

    if (allStepsDone && completionCondDone) {
      if (mission.requiresAdminApproval && !progress.approvedBy) {
        progress.status = 'pending_approval';
        progress.progressPercent = 95;
        grantsSummary.push(`مأموریت «${mission.displayTitle}» در صف تأیید مدیر/ارزیاب قرار گرفت`);
      } else {
        progress.status = 'completed';
        progress.progressPercent = 100;
        progress.completionCount += 1;
        progress.completedAt = nowIso;
        if (!progress.startedAt) progress.startedAt = nowIso;
        completedMissionIds.add(mission.id);

        if (mission.rewards.length > 0) {
          const missionRewardSummaries = executeRewardActions({
            actions: mission.rewards,
            profile,
            state,
            trustTier,
            sourceType: 'mission',
            sourceId: mission.id,
            eventId,
            idempotencyPrefix: `mission_complete::${mission.id}::c${progress.completionCount}::${profile.userId}`,
            reason: `تکمیل مأموریت «${mission.displayTitle}»`,
            actor: 'موتور مأموریت‌ها',
            campaignId: mission.campaignId,
            nowMs,
          });
          grantsSummary.push(`تکمیل مأموریت «${mission.displayTitle}»`, ...missionRewardSummaries);
        } else {
          grantsSummary.push(`تکمیل مأموریت «${mission.displayTitle}»`);
        }
      }
    } else if (progress.completedStepIds.length > 0 || newlyCompletedAnyStep) {
      progress.status = 'in_progress';
    } else {
      progress.status = 'available';
    }

    progress.lastUpdatedAt = nowIso;
  }

  return grantsSummary;
}

// ----------------------------------------------------------------------------
// Progression Engine (Paths, Chapters, Branching & Prior-Experience Fast-Track)
// ----------------------------------------------------------------------------
export function evaluateProgressionPathsForUser(
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  trustTier: TrustTier,
  eventId?: string,
  nowMs = Date.now()
): string[] {
  const summaries: string[] = [];
  const facts = extractUserFacts(profile, state);
  const nowIso = new Date(nowMs).toISOString();
  const missionById = new Map(state.missions.map((m) => [m.id, m]));
  const completedMissionSet = new Set(
    state.userMissions
      .filter((um) => um.userId === profile.userId && um.status === 'completed')
      .map((um) => um.missionId)
  );

  if (!Array.isArray(state.progressionPaths)) state.progressionPaths = [];
  if (!Array.isArray(state.userPathProgress)) state.userPathProgress = [];

  for (const path of state.progressionPaths) {
    if (path.status !== 'active') continue;
    if (!matchesAudience(path.audienceId, profile, state, facts)) continue;

    const orderedChapters = [...path.chapters].sort((a, b) => a.order - b.order);
    const applicableChapters = orderedChapters.filter(
      (ch) =>
        !ch.branchConditionTree ||
        ch.branchConditionTree.children.length === 0 ||
        evaluateRuleGroup(ch.branchConditionTree, facts).passed
    );

    const completedChapterIds: string[] = [];
    const fastTrackedChapterIds: string[] = [];
    const completedPathMissions: string[] = [];

    let totalWeight = 0;
    let earnedWeight = 0;

    for (const ch of applicableChapters) {
      const chMissions = ch.missionIds
        .map((mid) => missionById.get(mid))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));

      const chTotalWeight = chMissions.reduce((acc, m) => acc + (m.weight || 10), 0) || 10;
      totalWeight += chTotalWeight;

      // Check prior-experience fast-track bypass
      const canFastTrack =
        path.allowFastTrack &&
        ch.fastTrackConditionTree &&
        ch.fastTrackConditionTree.children.length > 0 &&
        evaluateRuleGroup(ch.fastTrackConditionTree, facts).passed;

      const mandatoryMissions = chMissions.filter((m) => m.isMandatory !== false);
      const allMandatoryDone =
        mandatoryMissions.length > 0 &&
        mandatoryMissions.every((m) => completedMissionSet.has(m.id));

      let chEarnedWeight = 0;
      for (const m of chMissions) {
        if (completedMissionSet.has(m.id)) {
          completedPathMissions.push(m.id);
          chEarnedWeight += m.weight || 10;
        }
      }

      if (allMandatoryDone || canFastTrack) {
        completedChapterIds.push(ch.id);
        if (canFastTrack && !allMandatoryDone) {
          fastTrackedChapterIds.push(ch.id);
          chEarnedWeight = chTotalWeight;
        } else {
          chEarnedWeight = Math.max(chEarnedWeight, chTotalWeight);
        }

        if (ch.completionBadgeId) {
          const bRes = executeRewardActions({
            actions: [{ id: `ch-bdg-${ch.id}`, type: 'grant_badge', badgeId: ch.completionBadgeId }],
            profile,
            state,
            trustTier,
            sourceType: 'mission',
            sourceId: ch.id,
            eventId,
            idempotencyPrefix: `chapter_complete::${path.id}::${ch.id}::${profile.userId}`,
            reason: `تکمیل فصل «${ch.title}» در مسیر «${path.title}»`,
            actor: 'موتور مسیر پیشرفت',
            nowMs,
          });
          summaries.push(...bRes);
        }
      }

      earnedWeight += chEarnedWeight;
    }

    const progressPercent =
      totalWeight > 0 ? Math.min(100, Math.round((earnedWeight / totalWeight) * 100)) : 0;
    const nextChapter = applicableChapters.find((ch) => !completedChapterIds.includes(ch.id));
    const isCompleted =
      applicableChapters.length > 0 && completedChapterIds.length === applicableChapters.length;

    if (isCompleted && path.completionBadgeId) {
      const pRes = executeRewardActions({
        actions: [{ id: `path-bdg-${path.id}`, type: 'grant_badge', badgeId: path.completionBadgeId }],
        profile,
        state,
        trustTier,
        sourceType: 'mission',
        sourceId: path.id,
        eventId,
        idempotencyPrefix: `path_complete::${path.id}::${profile.userId}`,
        reason: `تکمیل کامل مسیر «${path.title}»`,
        actor: 'موتور مسیر پیشرفت',
        nowMs,
      });
      summaries.push(...pRes);
    }

    const record: UserPathProgress = {
      userId: profile.userId,
      pathId: path.id,
      progressPercent,
      currentChapterId: nextChapter?.id || applicableChapters[applicableChapters.length - 1]?.id || null,
      completedChapterIds,
      fastTrackedChapterIds,
      completedMissionIds: completedPathMissions,
      isCompleted,
      updatedAt: nowIso,
    };

    const existingIdx = state.userPathProgress.findIndex(
      (up) => up.userId === profile.userId && up.pathId === path.id
    );
    if (existingIdx >= 0) state.userPathProgress[existingIdx] = record;
    else state.userPathProgress.push(record);
  }

  return summaries;
}

// ----------------------------------------------------------------------------
// Service Path Engine (8 Strictly Independent Lifecycle States!)
// CRITICAL INVARIANT: Gamification completion NEVER auto-approves real services.
// ----------------------------------------------------------------------------
export function evaluateServicePathsForUser(
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  trustTier: TrustTier,
  eventId?: string,
  nowMs = Date.now()
): string[] {
  const summaries: string[] = [];
  const facts = extractUserFacts(profile, state);
  const nowIso = new Date(nowMs).toISOString();
  const completedMissionSet = new Set(
    state.userMissions
      .filter((um) => um.userId === profile.userId && um.status === 'completed')
      .map((um) => um.missionId)
  );

  if (!Array.isArray(state.servicePaths)) state.servicePaths = [];
  if (!Array.isArray(state.userServicePaths)) state.userServicePaths = [];

  for (const sp of state.servicePaths) {
    if (!isEntityPublishedActive(sp.status, sp.startAt, sp.endAt, nowMs)) continue;

    // Mandatory Target Group & Entry Gate
    const audienceOk = matchesAudience(sp.audienceId, profile, state, facts);
    const entryOk =
      !sp.entryConditionTree ||
      sp.entryConditionTree.children.length === 0 ||
      evaluateRuleGroup(sp.entryConditionTree, facts).passed;

    let rec = state.userServicePaths.find(
      (usp) => usp.userId === profile.userId && usp.servicePathId === sp.id
    );

    if (!audienceOk || !entryOk) {
      continue;
    }

    if (!rec) {
      rec = {
        id: makeId('usp'),
        userId: profile.userId,
        servicePathId: sp.id,
        lifecycleState: 'gamification_not_started',
        gamificationProgressPercent: 0,
        completedMissionIds: [],
        submittedDocuments: [],
        updatedAt: nowIso,
      };
      state.userServicePaths.push(rec);
    }

    // Compute weighted gamification progress
    let totalWeight = 0;
    let earnedWeight = 0;
    const completedIds: string[] = [];
    for (const mid of sp.missionIds) {
      const w = sp.missionWeights[mid] || 10;
      totalWeight += w;
      if (completedMissionSet.has(mid)) {
        completedIds.push(mid);
        earnedWeight += w;
      }
    }

    const allMissionsDone =
      sp.missionIds.length > 0 ? completedIds.length === sp.missionIds.length : true;
    const condDone =
      !sp.completionConditionTree ||
      sp.completionConditionTree.children.length === 0 ||
      evaluateRuleGroup(sp.completionConditionTree, facts).passed;

    rec.completedMissionIds = completedIds;
    rec.gamificationProgressPercent =
      totalWeight > 0
        ? Math.min(100, Math.round((earnedWeight / totalWeight) * 100))
        : condDone
        ? 100
        : 0;

    // ONLY update states 1..3 automatically! NEVER touch states 4..8 (official request/review/approval/activation)
    const isPastGamification =
      rec.lifecycleState === 'service_requested' ||
      rec.lifecycleState === 'official_review_in_progress' ||
      rec.lifecycleState === 'approved' ||
      rec.lifecycleState === 'rejected' ||
      rec.lifecycleState === 'service_activated';

    if (!isPastGamification) {
      if (allMissionsDone && condDone) {
        if (rec.lifecycleState !== 'gamification_completed') {
          rec.lifecycleState = 'gamification_completed';
          rec.gamificationProgressPercent = 100;
          summaries.push(
            `شرایط گیمیفیکیشن مسیر خدمت «${sp.title}» تکمیل شد (تأیید رسمی خدمت نیازمند بررسی مستقل مرجع است)`
          );
          if (sp.completionBadgeId) {
            const bRes = executeRewardActions({
              actions: [{ id: `sp-bdg-${sp.id}`, type: 'grant_badge', badgeId: sp.completionBadgeId }],
              profile,
              state,
              trustTier,
              sourceType: 'mission',
              sourceId: sp.id,
              eventId,
              idempotencyPrefix: `service_path_gami_done::${sp.id}::${profile.userId}`,
              reason: `تکمیل شرایط گیمیفیکیشن برنامه «${sp.title}»`,
              actor: 'موتور مسیرهای خدمات',
              nowMs,
            });
            summaries.push(...bRes);
          }
        }
      } else if (completedIds.length > 0) {
        rec.lifecycleState = 'gamification_in_progress';
      } else {
        rec.lifecycleState = 'gamification_not_started';
      }
    }

    rec.updatedAt = nowIso;
  }

  return summaries;
}

export function submitServicePathOfficialRequest(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  servicePathId: string;
  documents: Array<{ title: string; urlOrNote: string }>;
}): { ok: boolean; error?: string; record?: UserServicePathRecord } {
  const { state, userId, servicePathId, documents } = params;
  const sp = state.servicePaths.find((s) => s.id === servicePathId);
  const profile = state.userProfiles.find((u) => u.userId === userId);
  if (!sp || !profile) return { ok: false, error: 'مسیر خدمت یا عضو یافت نشد.' };

  if (!matchesAudience(sp.audienceId, profile, state)) {
    return { ok: false, error: 'کاربر در جامعه هدف مصوب این خدمت قرار ندارد.' };
  }

  const rec = state.userServicePaths.find(
    (r) => r.userId === userId && r.servicePathId === servicePathId
  );
  if (!rec) {
    return { ok: false, error: 'مسیر خدمت برای این کاربر فعال نیست.' };
  }
  if (rec.lifecycleState !== 'gamification_completed') {
    return {
      ok: false,
      error: 'برای ثبت درخواست رسمی خدمت، ابتدا باید شرایط گیمیفیکیشن مسیر تکمیل شود.',
    };
  }

  const now = new Date().toISOString();
  rec.lifecycleState = 'service_requested';
  rec.requestSubmittedAt = now;
  rec.submittedDocuments = documents.map((d) => ({ ...d, submittedAt: now }));
  rec.updatedAt = now;

  appendAuditLog(state, {
    actor: profile.fullName,
    action: 'service_path_decision',
    entityType: 'service_path_request',
    entityId: rec.id,
    targetUserId: userId,
    summary: `ثبت درخواست رسمی خدمت «${sp.title}» جهت بررسی توسط ${sp.finalApprovingAuthority}`,
  });

  return { ok: true, record: rec };
}

export function decideServicePathOfficialStatus(params: {
  state: GamificationDatabaseSnapshot;
  recordId: string;
  nextState: Extract<
    ServicePathLifecycleState,
    'official_review_in_progress' | 'approved' | 'rejected' | 'service_activated'
  >;
  reviewNote: string;
  actor: string;
}): UserServicePathRecord | null {
  const { state, recordId, nextState, reviewNote, actor } = params;
  const rec = state.userServicePaths.find((r) => r.id === recordId);
  if (!rec) return null;

  const now = new Date().toISOString();
  rec.lifecycleState = nextState;
  rec.reviewedBy = actor;
  rec.reviewNote = reviewNote;
  rec.updatedAt = now;
  if (nextState === 'approved' || nextState === 'rejected') rec.decisionAt = now;
  if (nextState === 'service_activated') rec.activatedAt = now;

  const sp = state.servicePaths.find((s) => s.id === rec.servicePathId);
  appendAuditLog(state, {
    actor,
    action: 'service_path_decision',
    entityType: 'service_path_request',
    entityId: rec.id,
    targetUserId: rec.userId,
    summary: `تغییر وضعیت رسمی خدمت «${sp?.title || rec.servicePathId}» به «${
      SERVICE_PATH_LIFECYCLE_LABELS[nextState].label
    }» (${reviewNote})`,
  });

  return rec;
}

// ----------------------------------------------------------------------------
// Badge Engine (Single-Skill Isolation + Direct Conditions + Explainability)
// ----------------------------------------------------------------------------
export function evaluateBadgesForUser(
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  trustTier: TrustTier,
  eventId?: string,
  nowMs = Date.now()
): string[] {
  const grantsSummary: string[] = [];
  const facts = extractUserFacts(profile, state);

  // Per-skill verified badge: grant ONLY for individually verified skills (NEVER sibling skills!)
  const verifiedSkillTemplateBadge = state.badges.find(
    (b) => b.code === 'skill_verified_single' && b.status === 'active'
  );
  if (verifiedSkillTemplateBadge) {
    for (const sk of profile.skills) {
      if (sk.verificationStatus !== 'verified' || sk.verifiedLevel <= 0) continue;
      const alreadyHasForSkill = state.userBadges.some(
        (ub) =>
          ub.userId === profile.userId &&
          ub.badgeId === verifiedSkillTemplateBadge.id &&
          ub.targetSkillId === sk.skillId &&
          ub.status === 'active'
      );
      if (!alreadyHasForSkill) {
        const res = executeRewardActions({
          actions: [
            {
              id: `per-skill-bdg-${sk.skillId}`,
              type: 'grant_badge',
              badgeId: verifiedSkillTemplateBadge.id,
              targetSkillId: sk.skillId,
            },
          ],
          profile,
          state,
          trustTier: 'verified',
          sourceType: 'badge',
          sourceId: verifiedSkillTemplateBadge.id,
          eventId,
          idempotencyPrefix: `single_skill_verified::${profile.userId}::${sk.skillId}`,
          reason: `نشان مهارت «${sk.skillTitle}» صادر شد، زیرا مهارت توسط ${
            sk.evaluatorOrAuthority || 'ارزیاب معتبر'
          } تأیید شده است.`,
          actor: sk.evaluatorOrAuthority || 'ارزیاب تخصصی',
          targetSkillId: sk.skillId,
          targetSkillTitle: sk.skillTitle,
          nowMs,
        });
        grantsSummary.push(...res);
      }
    }
  }

  for (const badge of state.badges) {
    if (badge.code === 'skill_verified_single') continue; // handled per-skill above
    if (!isEntityPublishedActive(badge.status, badge.publishAt, null, nowMs)) continue;
    if (!matchesAudience(badge.audienceId, profile, state, facts)) continue;

    const existing = state.userBadges.find(
      (ub) => ub.userId === profile.userId && ub.badgeId === badge.id && ub.status === 'active'
    );
    if (existing && existing.expiresAt && new Date(existing.expiresAt).getTime() < nowMs) {
      existing.status = 'expired';
    }

    const activeIds = new Set(
      state.userBadges
        .filter((ub) => ub.userId === profile.userId && ub.status === 'active')
        .map((ub) => ub.badgeId)
    );
    if (!badge.prerequisiteBadgeIds.every((pid) => activeIds.has(pid))) continue;

    if (badge.isMultiStage && badge.stages.length > 0) {
      const sortedStages = [...badge.stages].sort((a, b) => a.stageNumber - b.stageNumber);
      for (const stage of sortedStages) {
        const currentGrant = state.userBadges.find(
          (ub) => ub.userId === profile.userId && ub.badgeId === badge.id && ub.status === 'active'
        );
        if (currentGrant && currentGrant.stageNumber >= stage.stageNumber) continue;
        if (!evaluateRuleGroup(stage.conditionTree, facts).passed) break;

        if (currentGrant) {
          currentGrant.stageNumber = stage.stageNumber;
          currentGrant.reason = `ارتقا به مرحله ${stage.stageNumber}: ${stage.title}`;
        } else {
          state.userBadges.unshift({
            id: makeId('ubdg'),
            userId: profile.userId,
            badgeId: badge.id,
            stageNumber: stage.stageNumber,
            status: 'active',
            approvalState: 'approved',
            grantedAt: new Date(nowMs).toISOString(),
            expiresAt:
              !badge.isPermanent && badge.validDays
                ? new Date(nowMs + badge.validDays * 86400000).toISOString()
                : null,
            eventId,
            idempotencyKey: `badge_stage::${badge.id}::s${stage.stageNumber}::${profile.userId}`,
            reason: `دریافت مرحله ${stage.stageNumber} نشان «${badge.title}»`,
            grantedBy: 'موتور نشان‌ها',
          });
        }

        const sub = executeRewardActions({
          actions: stage.rewards,
          profile,
          state,
          trustTier,
          sourceType: 'badge',
          sourceId: badge.id,
          eventId,
          idempotencyPrefix: `badge_stage_rw::${badge.id}::s${stage.stageNumber}::${profile.userId}`,
          reason: `پاداش مرحله ${stage.stageNumber} نشان «${badge.title}»`,
          actor: 'موتور نشان‌ها',
          campaignId: badge.campaignId,
          nowMs,
        });
        grantsSummary.push(`نشان «${badge.title}» (مرحله ${stage.stageNumber})`, ...sub);
      }
      continue;
    }

    if (!existing && badge.conditionTree && badge.conditionTree.children.length > 0) {
      if (evaluateRuleGroup(badge.conditionTree, facts).passed) {
        const sub = executeRewardActions({
          actions: [{ id: `auto-bdg-${badge.id}`, type: 'grant_badge', badgeId: badge.id }],
          profile,
          state,
          trustTier,
          sourceType: 'badge',
          sourceId: badge.id,
          eventId,
          idempotencyPrefix: `auto_badge::${badge.id}::${profile.userId}`,
          reason: `احراز شرایط نشان «${badge.title}»`,
          actor: 'موتور نشان‌ها',
          campaignId: badge.campaignId,
          nowMs,
        });
        grantsSummary.push(...sub);
      }
    }
  }

  return grantsSummary;
}

export function explainBadgeEligibility(
  userId: string,
  badgeId: string,
  state: GamificationDatabaseSnapshot
): BadgeEligibilityExplanation | null {
  const profile = state.userProfiles.find((u) => u.userId === userId);
  const badge = state.badges.find((b) => b.id === badgeId);
  if (!profile || !badge) return null;

  const facts = extractUserFacts(profile, state);
  const grant = state.userBadges.find((ub) => ub.userId === userId && ub.badgeId === badgeId);
  const activeIds = new Set(
    state.userBadges
      .filter((ub) => ub.userId === userId && ub.status === 'active')
      .map((ub) => ub.badgeId)
  );
  const missingPrereqs = badge.prerequisiteBadgeIds
    .filter((pid) => !activeIds.has(pid))
    .map((pid) => state.badges.find((b) => b.id === pid)?.title || pid);

  const audienceMet = matchesAudience(badge.audienceId, profile, state, facts);
  const trace = badge.conditionTree ? evaluateRuleGroup(badge.conditionTree, facts) : null;
  const conditionPassed = trace ? trace.passed : true;

  let summary = '';
  if (grant?.status === 'active') {
    summary = grant.reason || `عضو نشان «${badge.title}» را دریافت کرده است.`;
  } else if (grant?.approvalState === 'pending_approval') {
    summary = 'شرایط نشان احراز شده و در انتظار تأیید مدیر/ارزیاب است.';
  } else if (grant?.status === 'revoked' || grant?.status === 'suspended') {
    summary = `این نشان در وضعیت ${grant.status === 'revoked' ? 'لغوشده' : 'معلق'} است: ${grant.revokedReason || 'توسط مدیر'}`;
  } else if (!audienceMet) {
    summary = 'عضو در جامعه هدف این نشان قرار ندارد.';
  } else if (missingPrereqs.length > 0) {
    summary = `پیش‌نیازهای دریافت‌نشده: ${missingPrereqs.join('، ')}`;
  } else if (trace && !trace.passed) {
    summary = `شروط محقق‌نشده: ${summarizeFailedReasons(trace).join(' | ')}`;
  } else {
    summary = 'شروط نشان احراز شده‌اند.';
  }

  return {
    badgeId: badge.id,
    badgeTitle: badge.title,
    earned: grant?.status === 'active',
    grantStatus: grant?.status,
    prerequisitesMet: missingPrereqs.length === 0,
    missingPrerequisites: missingPrereqs,
    audienceMet,
    conditionPassed,
    trace,
    summary,
  };
}

// ----------------------------------------------------------------------------
// Event Processor (Central Idempotent Entry Point Across All 6 Engines)
// ----------------------------------------------------------------------------
export function processGamificationEvent(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  eventType: string;
  trustTier?: TrustTier;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
  nowMs?: number;
}): {
  eventLog: GamificationEventLog;
  duplicate: boolean;
  grantsSummary: string[];
  matchedRuleIds: string[];
} {
  const { state, userId, eventType, payload = {} } = params;
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const idempotencyKey =
    params.idempotencyKey ||
    `${eventType}::${userId}::${JSON.stringify(payload)}::${Math.floor(nowMs / 1000)}`;

  // 1. Strict Event Idempotency Guard
  const existingEvent = state.eventLog.find((e) => e.idempotencyKey === idempotencyKey);
  if (existingEvent) {
    return {
      eventLog: existingEvent,
      duplicate: true,
      grantsSummary: [],
      matchedRuleIds: [],
    };
  }

  const profile = state.userProfiles.find((u) => u.userId === userId);
  if (!profile) {
    const emptyLog: GamificationEventLog = {
      id: makeId('evt'),
      idempotencyKey,
      eventType,
      userId,
      trustTier: params.trustTier || 'self_declared',
      payload,
      matchedRuleIds: [],
      grantsSummary: [],
      anomalyFlag: false,
      processedAt: nowIso,
    };
    return { eventLog: emptyLog, duplicate: false, grantsSummary: [], matchedRuleIds: [] };
  }

  const eventDef = state.eventDefinitions.find((ed) => ed.code === eventType);
  const trustTier: TrustTier = params.trustTier || eventDef?.defaultTrustTier || 'self_declared';
  const eventId = makeId('evt');

  profile.lastActiveAt = nowIso;
  profile.isActive = true;

  // 2. Anti-Fraud & Anomaly Detection
  const anomaly = detectEventAnomalies(userId, eventType, payload, profile, state, nowMs);
  if (anomaly) {
    anomaly.eventId = eventId;
    state.fraudAlerts.unshift(anomaly);
    appendAuditLog(state, {
      actor: 'سامانه ضدتقلب',
      action: 'fraud_flagged',
      entityType: 'event',
      entityId: eventId,
      targetUserId: userId,
      summary: anomaly.message,
    });
    if (anomaly.severity === 'high') {
      const blockedLog: GamificationEventLog = {
        id: eventId,
        idempotencyKey,
        eventType,
        userId,
        trustTier,
        payload,
        matchedRuleIds: [],
        grantsSummary: [],
        anomalyFlag: true,
        anomalyReason: anomaly.message,
        processedAt: nowIso,
      };
      state.eventLog.unshift(blockedLog);
      return { eventLog: blockedLog, duplicate: false, grantsSummary: [], matchedRuleIds: [] };
    }
  }

  const matchedRuleIds: string[] = [];
  const grantsSummary: string[] = [];

  // 3. Evaluate Active Rules
  const facts = extractUserFacts(profile, state, { type: eventType, trustTier, payload });
  const candidateRules = state.rules
    .filter((r) => isEntityPublishedActive(r.status, r.publishAt, r.expireAt, nowMs))
    .filter((r) => r.triggerEvents.includes('*') || r.triggerEvents.includes(eventType))
    .sort((a, b) => b.priority - a.priority);

  for (const rule of candidateRules) {
    if (rule.requireVerifiedEvent && (TRUST_TIER_META[trustTier]?.level || 1) < 3) continue;
    if (!matchesAudience(rule.audienceId, profile, state, facts)) continue;

    const previousExecutions = state.eventLog.filter(
      (e) => e.userId === userId && e.matchedRuleIds.includes(rule.id)
    );
    if (rule.isOneTime && previousExecutions.length > 0) continue;
    if (rule.maxExecutionsPerUser !== null && previousExecutions.length >= rule.maxExecutionsPerUser) {
      continue;
    }
    if (rule.cooldownMinutes !== null && rule.cooldownMinutes > 0 && previousExecutions.length > 0) {
      const lastMs = Math.max(...previousExecutions.map((e) => new Date(e.processedAt).getTime()));
      if (nowMs - lastMs < rule.cooldownMinutes * 60 * 1000) continue;
    }
    if (rule.dailyCap !== null && rule.dailyCap > 0) {
      const dayAgo = nowMs - 86400000;
      const todayCount = previousExecutions.filter(
        (e) => new Date(e.processedAt).getTime() >= dayAgo
      ).length;
      if (todayCount >= rule.dailyCap) continue;
    }

    const trace = evaluateRuleGroup(rule.conditionTree, facts);
    if (!trace.passed) continue;

    matchedRuleIds.push(rule.id);
    const ruleScopeKey = rule.isOneTime
      ? `rule::${rule.id}::v${rule.version}::${userId}::once`
      : `rule::${rule.id}::v${rule.version}::${userId}::${idempotencyKey}`;

    const ruleGrants = executeRewardActions({
      actions: rule.actions,
      profile,
      state,
      trustTier,
      sourceType: 'rule',
      sourceId: rule.id,
      ruleId: rule.id,
      ruleVersion: rule.version,
      eventId,
      idempotencyPrefix: ruleScopeKey,
      reason: `اجرای قانون «${rule.title}» (نسخه ${rule.version})`,
      actor: 'موتور قوانین',
      campaignId: rule.campaignId,
      targetSkillId: typeof payload.skillId === 'string' ? payload.skillId : undefined,
      targetSkillTitle: typeof payload.skillTitle === 'string' ? payload.skillTitle : undefined,
      nowMs,
    });
    grantsSummary.push(...ruleGrants);
  }

  // 4. Run Mission -> Progression Path -> Service Path -> Badge -> Level Engines
  grantsSummary.push(...evaluateMissionsForUser(profile, state, trustTier, eventId, nowMs));
  grantsSummary.push(...evaluateProgressionPathsForUser(profile, state, trustTier, eventId, nowMs));
  grantsSummary.push(...evaluateServicePathsForUser(profile, state, trustTier, eventId, nowMs));
  grantsSummary.push(...evaluateBadgesForUser(profile, state, trustTier, eventId, nowMs));
  recalculateUserLevel(profile, state);

  const logEntry: GamificationEventLog = {
    id: eventId,
    idempotencyKey,
    eventType,
    userId,
    trustTier,
    payload,
    matchedRuleIds,
    grantsSummary,
    anomalyFlag: Boolean(anomaly),
    anomalyReason: anomaly?.message,
    processedAt: nowIso,
  };
  state.eventLog.unshift(logEntry);
  if (state.eventLog.length > 1200) {
    state.eventLog.length = 1200;
  }

  return {
    eventLog: logEntry,
    duplicate: false,
    grantsSummary,
    matchedRuleIds,
  };
}

// ----------------------------------------------------------------------------
// Domain Helpers: Feedback, Skill Verification, Approvals, Org Confirmation
// ----------------------------------------------------------------------------
export function submitFeedbackWithValidation(params: {
  state: GamificationDatabaseSnapshot;
  fromUserId: string;
  toUserId: string;
  text: string;
  category: UserFeedbackRecord['category'];
  autoConfirmRecipient?: boolean;
}): { ok: boolean; feedback?: UserFeedbackRecord; error?: string; grantsSummary: string[] } {
  const { state, fromUserId, toUserId, text, category, autoConfirmRecipient = false } = params;
  const sender = state.userProfiles.find((u) => u.userId === fromUserId);
  const receiver = state.userProfiles.find((u) => u.userId === toUserId);
  if (!sender || !receiver) return { ok: false, error: 'فرستنده یا گیرنده یافت نشد.', grantsSummary: [] };

  const trimmed = text.trim();
  if (fromUserId === toUserId) {
    processGamificationEvent({
      state,
      userId: fromUserId,
      eventType: 'FeedbackSubmitted',
      trustTier: 'self_declared',
      payload: { toUserId, text: trimmed },
      idempotencyKey: `fb_self::${fromUserId}::${Date.now()}`,
    });
    return { ok: false, error: 'ارسال بازخورد به خود مجاز نیست.', grantsSummary: [] };
  }

  const isDuplicateText = (sender.feedbacksGiven || []).some(
    (f) => f.toUserId === toUserId && f.text.trim() === trimmed
  );
  const isValidQuality = trimmed.length >= 15 && !isDuplicateText;
  const now = new Date().toISOString();

  const fb: UserFeedbackRecord = {
    id: makeId('fb'),
    fromUserId,
    fromUserName: sender.fullName,
    toUserId,
    toUserName: receiver.fullName,
    text: trimmed,
    category,
    isValidQuality,
    recipientConfirmed: autoConfirmRecipient && isValidQuality,
    reportedInappropriate: false,
    createdAt: now,
    confirmedAt: autoConfirmRecipient && isValidQuality ? now : undefined,
  };

  if (!sender.feedbacksGiven) sender.feedbacksGiven = [];
  if (!receiver.feedbacksReceived) receiver.feedbacksReceived = [];
  sender.feedbacksGiven.unshift(fb);
  receiver.feedbacksReceived.unshift(fb);

  const resSender = processGamificationEvent({
    state,
    userId: fromUserId,
    eventType: 'FeedbackSubmitted',
    trustTier: fb.recipientConfirmed ? 'real_verified_outcome' : 'documented',
    payload: { feedbackId: fb.id, toUserId, text: trimmed, isValidQuality, recipientConfirmed: fb.recipientConfirmed },
    idempotencyKey: `fb_submit::${fb.id}`,
  });

  if (isValidQuality) {
    processGamificationEvent({
      state,
      userId: toUserId,
      eventType: 'FeedbackReceived',
      trustTier: fb.recipientConfirmed ? 'real_verified_outcome' : 'verified',
      payload: { feedbackId: fb.id, fromUserId, isValidQuality },
      idempotencyKey: `fb_recv::${fb.id}`,
    });
  }

  return { ok: true, feedback: fb, grantsSummary: resSender.grantsSummary };
}

export function confirmFeedbackByRecipient(params: {
  state: GamificationDatabaseSnapshot;
  feedbackId: string;
  recipientUserId: string;
}): { ok: boolean; grantsSummary: string[] } {
  const { state, feedbackId, recipientUserId } = params;
  const receiver = state.userProfiles.find((u) => u.userId === recipientUserId);
  const fb = receiver?.feedbacksReceived?.find((f) => f.id === feedbackId);
  if (!receiver || !fb || !fb.isValidQuality || fb.reportedInappropriate) {
    return { ok: false, grantsSummary: [] };
  }

  const now = new Date().toISOString();
  fb.recipientConfirmed = true;
  fb.confirmedAt = now;

  const sender = state.userProfiles.find((u) => u.userId === fb.fromUserId);
  const senderCopy = sender?.feedbacksGiven?.find((f) => f.id === feedbackId);
  if (senderCopy) {
    senderCopy.recipientConfirmed = true;
    senderCopy.confirmedAt = now;
  }

  const res = processGamificationEvent({
    state,
    userId: fb.fromUserId,
    eventType: 'FeedbackConfirmed',
    trustTier: 'real_verified_outcome',
    payload: { feedbackId, toUserId: recipientUserId },
    idempotencyKey: `fb_confirm::${feedbackId}`,
  });

  return { ok: true, grantsSummary: res.grantsSummary };
}

export function evaluateOrVerifySingleSkill(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  skillRecordId: string;
  nextStatus: 'evaluated' | 'verified' | 'rejected';
  verifiedLevel: 0 | SkillProficiencyLevel;
  method: SkillVerificationMethod;
  evaluatorName: string;
}): { ok: boolean; grantsSummary: string[] } {
  const { state, userId, skillRecordId, nextStatus, verifiedLevel, method, evaluatorName } = params;
  const profile = state.userProfiles.find((u) => u.userId === userId);
  const skill = profile?.skills.find((s) => s.id === skillRecordId || s.skillId === skillRecordId);
  if (!profile || !skill) return { ok: false, grantsSummary: [] };

  const now = new Date().toISOString();
  skill.verificationStatus = nextStatus;
  skill.verifiedLevel = nextStatus === 'rejected' ? 0 : verifiedLevel;
  skill.verificationMethod = method;
  skill.evaluatorOrAuthority = evaluatorName;
  skill.lastEvaluatedAt = now;
  skill.updatedAt = now;
  if (nextStatus === 'verified') skill.verifiedAt = now;

  appendAuditLog(state, {
    actor: evaluatorName,
    action: 'approval_decision',
    entityType: 'user_skill',
    entityId: skill.id,
    targetUserId: userId,
    summary: `ارزیابی مهارت «${skill.skillTitle}» برای ${profile.fullName}: وضعیت=${nextStatus}، سطح=${verifiedLevel}`,
  });

  const res = processGamificationEvent({
    state,
    userId,
    eventType: nextStatus === 'verified' ? 'SkillVerified' : 'SkillEvaluated',
    trustTier: nextStatus === 'rejected' ? 'documented' : 'verified',
    payload: {
      skillId: skill.skillId,
      skillTitle: skill.skillTitle,
      verifiedLevel,
      evaluatorName,
    },
    idempotencyKey: `skill_eval::${userId}::${skill.skillId}::${nextStatus}::${verifiedLevel}`,
  });

  return { ok: true, grantsSummary: res.grantsSummary };
}

export function confirmOrgMembershipByManager(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  orgId: string;
  nextStatus: OrgMembershipVerificationStatus;
  managerName: string;
}): boolean {
  const { state, userId, orgId, nextStatus, managerName } = params;
  const profile = state.userProfiles.find((u) => u.userId === userId);
  const org = profile?.organizations.find((o) => o.id === orgId);
  if (!profile || !org) return false;

  const now = new Date().toISOString();
  org.membershipStatus = nextStatus;
  org.verificationStatus = nextStatus === 'self_declared' ? 'submitted' : 'verified';
  org.confirmedByManagerName = managerName;
  if (nextStatus !== 'self_declared') org.verifiedAt = now;

  appendAuditLog(state, {
    actor: managerName,
    action: 'approval_decision',
    entityType: 'organization_membership',
    entityId: org.id,
    targetUserId: userId,
    summary: `تغییر وضعیت عضویت در «${org.name}» برای ${profile.fullName} به ${nextStatus}`,
  });

  if (nextStatus !== 'self_declared') {
    processGamificationEvent({
      state,
      userId,
      eventType: 'OrganizationVerified',
      trustTier: 'verified',
      payload: { orgId: org.id, orgName: org.name, membershipStatus: nextStatus },
      idempotencyKey: `org_confirm::${userId}::${org.id}::${nextStatus}`,
    });
  }
  return true;
}

export function approvePendingMissionByAdmin(params: {
  state: GamificationDatabaseSnapshot;
  userMissionId: string;
  approve: boolean;
  actor: string;
}): boolean {
  const { state, userMissionId, approve, actor } = params;
  const um = state.userMissions.find((x) => x.id === userMissionId);
  const profile = um ? state.userProfiles.find((u) => u.userId === um.userId) : undefined;
  const mission = um ? state.missions.find((m) => m.id === um.missionId) : undefined;
  if (!um || !profile || !mission) return false;

  const now = new Date().toISOString();
  if (approve) {
    um.approvedBy = actor;
    um.status = 'completed';
    um.progressPercent = 100;
    um.completionCount += 1;
    um.completedAt = now;
    um.lastUpdatedAt = now;

    if (mission.rewards.length > 0) {
      executeRewardActions({
        actions: mission.rewards,
        profile,
        state,
        trustTier: 'verified',
        sourceType: 'mission',
        sourceId: mission.id,
        idempotencyPrefix: `mission_approved::${mission.id}::c${um.completionCount}::${profile.userId}`,
        reason: `تأیید مأموریت «${mission.displayTitle}» توسط ${actor}`,
        actor,
        campaignId: mission.campaignId,
      });
    }
    evaluateProgressionPathsForUser(profile, state, 'verified');
    evaluateServicePathsForUser(profile, state, 'verified');
    evaluateBadgesForUser(profile, state, 'verified');
    recalculateUserLevel(profile, state);
  } else {
    um.status = 'in_progress';
    um.progressPercent = 50;
    um.lastUpdatedAt = now;
  }

  appendAuditLog(state, {
    actor,
    action: 'approval_decision',
    entityType: 'user_mission',
    entityId: um.id,
    targetUserId: um.userId,
    summary: `${approve ? 'تأیید' : 'رد'} مأموریت «${mission.displayTitle}» برای ${profile.fullName}`,
  });
  return true;
}

// ----------------------------------------------------------------------------
// Interactive Admin Simulation & Testing Workbench (Section 11 — Dry Run or Commit)
// ----------------------------------------------------------------------------
export function simulateAdminScenario(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  eventType: string;
  trustTier?: TrustTier;
  payload?: Record<string, unknown>;
  mode: 'dry_run' | 'commit';
  idempotencyKey?: string;
}): AdminSimulationResult {
  const workingState: GamificationDatabaseSnapshot =
    params.mode === 'dry_run'
      ? (JSON.parse(JSON.stringify(params.state)) as GamificationDatabaseSnapshot)
      : params.state;

  const profile = workingState.userProfiles.find((u) => u.userId === params.userId);
  if (!profile) {
    return {
      mode: params.mode,
      userId: params.userId,
      userFullName: params.userId,
      eventType: params.eventType,
      trustTier: params.trustTier || 'self_declared',
      duplicate: false,
      progressBeforePercent: 0,
      progressAfterPercent: 0,
      pointsBefore: {},
      pointsAfter: {},
      completedMissionsDelta: [],
      grantedBadgesDelta: [],
      matchedRuleIds: [],
      grantsSummary: [],
      missionExplanations: [],
      humanExplanations: ['کاربر انتخاب‌شده در سامانه یافت نشد.'],
      servicePathStatuses: [],
    };
  }

  const generalPath = workingState.progressionPaths[0];
  const beforePath = generalPath
    ? workingState.userPathProgress.find(
        (up) => up.userId === profile.userId && up.pathId === generalPath.id
      )
    : undefined;
  const progressBeforePercent = beforePath?.progressPercent || 0;
  const pointsBefore = computeUserPointBalances(profile.userId, workingState).byCode;
  const completedMissionsBefore = new Set(
    workingState.userMissions
      .filter((um) => um.userId === profile.userId && um.status === 'completed')
      .map((um) => um.missionId)
  );
  const grantedBadgesBefore = new Set(
    workingState.userBadges
      .filter((ub) => ub.userId === profile.userId && ub.status === 'active')
      .map((ub) => ub.id)
  );

  // Run real Event Processor
  const proc = processGamificationEvent({
    state: workingState,
    userId: profile.userId,
    eventType: params.eventType,
    trustTier: params.trustTier,
    payload: params.payload,
    idempotencyKey:
      params.idempotencyKey || `sim::${params.eventType}::${profile.userId}::${Date.now()}`,
  });

  const afterPath = generalPath
    ? workingState.userPathProgress.find(
        (up) => up.userId === profile.userId && up.pathId === generalPath.id
      )
    : undefined;
  const progressAfterPercent = afterPath?.progressPercent || 0;
  const pointsAfter = computeUserPointBalances(profile.userId, workingState).byCode;

  const completedMissionsDelta = workingState.userMissions
    .filter(
      (um) =>
        um.userId === profile.userId &&
        um.status === 'completed' &&
        !completedMissionsBefore.has(um.missionId)
    )
    .map((um) => ({
      missionId: um.missionId,
      title: workingState.missions.find((m) => m.id === um.missionId)?.displayTitle || um.missionId,
    }));

  const grantedBadgesDelta = workingState.userBadges
    .filter(
      (ub) =>
        ub.userId === profile.userId &&
        ub.status === 'active' &&
        !grantedBadgesBefore.has(ub.id)
    )
    .map((ub) => {
      const b = workingState.badges.find((x) => x.id === ub.badgeId);
      return {
        badgeId: ub.badgeId,
        title: ub.targetSkillTitle ? `${b?.title || ub.badgeId} (${ub.targetSkillTitle})` : b?.title || ub.badgeId,
        reason: ub.reason,
      };
    });

  // Produce clear human-readable Persian explanations for every active mission
  const factsAfter = extractUserFacts(profile, workingState, {
    type: params.eventType,
    trustTier: proc.eventLog.trustTier,
    payload: params.payload,
  });
  const missionExplanations = workingState.missions
    .filter((m) => m.status === 'active')
    .slice(0, 14)
    .map((m) => {
      const um = workingState.userMissions.find(
        (x) => x.userId === profile.userId && x.missionId === m.id
      );
      const status = um?.status || 'available';
      if (status === 'completed') {
        return {
          missionId: m.id,
          title: m.displayTitle,
          status,
          reason: `مأموریت «${m.displayTitle}» با موفقیت تکمیل شده است.`,
        };
      }
      if (status === 'pending_approval') {
        return {
          missionId: m.id,
          title: m.displayTitle,
          status,
          reason: `شروط «${m.displayTitle}» انجام شده و در انتظار تأیید مدیر/ارزیاب است.`,
        };
      }
      const failedSteps: string[] = [];
      for (const st of m.steps) {
        const tr = evaluateRuleGroup(st.conditionTree, factsAfter);
        if (!tr.passed) {
          failedSteps.push(...summarizeFailedReasons(tr));
        }
      }
      if (m.completionConditionTree) {
        const tr = evaluateRuleGroup(m.completionConditionTree, factsAfter);
        if (!tr.passed) failedSteps.push(...summarizeFailedReasons(tr));
      }
      return {
        missionId: m.id,
        title: m.displayTitle,
        status,
        reason:
          failedSteps.length > 0
            ? `مأموریت «${m.displayTitle}» تکمیل نشد، زیرا شروط زیر هنوز محقق نشده‌اند: ${failedSteps.join(' ، ')}`
            : `مأموریت «${m.displayTitle}» در انتظار انجام مراحل است.`,
      };
    });

  const humanExplanations: string[] = [];
  if (proc.duplicate) {
    humanExplanations.push('این رویداد با کلید Idempotency تکراری ارسال شد و هیچ پاداش تکراری صادر نشد.');
  }
  if (proc.eventLog.anomalyFlag && proc.eventLog.anomalyReason) {
    humanExplanations.push(`هشدار ضدتقلب: ${proc.eventLog.anomalyReason}`);
  }
  if (
    params.eventType === 'PersonalIdentityVerified' ||
    params.eventType === 'EducationSubmitted' ||
    params.eventType === 'ActivityEnvironmentAdded' ||
    params.eventType === 'GroupJoined'
  ) {
    humanExplanations.push(
      'طبق سیاست پلتفرم، ثبت یا احراز صرف اطلاعات هویتی، علمی، لینک رسانه یا عضویت خوداظهاری به خودی خود امتیاز یا نشان ایجاد نمی‌کند.'
    );
  }
  for (const b of grantedBadgesDelta) {
    humanExplanations.push(b.reason);
  }
  if (completedMissionsDelta.length > 0) {
    humanExplanations.push(
      `مأموریت‌های تکمیل‌شده جدید: ${completedMissionsDelta.map((x) => x.title).join('، ')}`
    );
  }
  if (humanExplanations.length === 0) {
    humanExplanations.push(
      'رویداد پردازش شد؛ شروط لازم برای صدور نشان یا امتیاز جدید در این مرحله محقق نشد.'
    );
  }

  const servicePathStatuses = workingState.userServicePaths
    .filter((usp) => usp.userId === profile.userId)
    .map((usp) => ({
      servicePathId: usp.servicePathId,
      title: workingState.servicePaths.find((s) => s.id === usp.servicePathId)?.title || usp.servicePathId,
      lifecycleState: usp.lifecycleState,
      gamificationProgressPercent: usp.gamificationProgressPercent,
    }));

  return {
    mode: params.mode,
    userId: profile.userId,
    userFullName: profile.fullName,
    eventType: params.eventType,
    trustTier: proc.eventLog.trustTier,
    duplicate: proc.duplicate,
    progressBeforePercent,
    progressAfterPercent,
    pointsBefore,
    pointsAfter,
    completedMissionsDelta,
    grantedBadgesDelta,
    matchedRuleIds: proc.matchedRuleIds,
    grantsSummary: proc.grantsSummary,
    missionExplanations,
    humanExplanations,
    servicePathStatuses,
  };
}

// ----------------------------------------------------------------------------
// Dry Run Rule Simulator (Zero State Mutation)
// ----------------------------------------------------------------------------
export function dryRunRule(
  rule: GamificationRule,
  state: GamificationDatabaseSnapshot,
  sampleEventType?: string
): RuleDryRunReport {
  const results: RuleDryRunUserResult[] = [];
  const effectiveEvent = sampleEventType || rule.triggerEvents[0] || '*';

  for (const profile of state.userProfiles) {
    const facts = extractUserFacts(profile, state, {
      type: effectiveEvent,
      trustTier: 'verified',
    });
    const audienceMatched = matchesAudience(rule.audienceId, profile, state, facts);
    const trace = evaluateRuleGroup(rule.conditionTree, facts);
    const alreadyExecutedCount = state.eventLog.filter(
      (e) => e.userId === profile.userId && e.matchedRuleIds.includes(rule.id)
    ).length;

    let blockedReason: string | undefined;
    if (!audienceMatched) {
      blockedReason = 'خارج از جامعه هدف';
    } else if (!trace.passed) {
      blockedReason = summarizeFailedReasons(trace).join(' | ');
    } else if (rule.isOneTime && alreadyExecutedCount > 0) {
      blockedReason = 'قانون یک‌باره است و قبلاً برای این عضو اجرا شده';
    } else if (rule.maxExecutionsPerUser !== null && alreadyExecutedCount >= rule.maxExecutionsPerUser) {
      blockedReason = 'سقف دفعات اجرای قانون برای این عضو تکمیل شده است';
    }

    const wouldTrigger = audienceMatched && trace.passed && !blockedReason;
    results.push({
      userId: profile.userId,
      fullName: profile.fullName,
      audienceMatched,
      conditionsPassed: trace.passed,
      alreadyExecutedCount,
      wouldTrigger,
      blockedReason,
      trace,
      plannedActions: wouldTrigger ? rule.actions : [],
    });
  }

  return {
    ruleId: rule.id,
    ruleTitle: rule.title,
    evaluatedAt: new Date().toISOString(),
    totalUsers: results.length,
    eligibleCount: results.filter((r) => r.audienceMatched && r.conditionsPassed).length,
    wouldTriggerCount: results.filter((r) => r.wouldTrigger).length,
    userResults: results,
  };
}

// ----------------------------------------------------------------------------
// Admin Revocation, Suspension, Restoration & Manual Point Adjustment
// ----------------------------------------------------------------------------
export function updateBadgeGrantStatus(params: {
  state: GamificationDatabaseSnapshot;
  grantId: string;
  nextStatus: RewardGrantStatus;
  reason: string;
  actor: string;
}): UserBadgeGrant | null {
  const { state, grantId, nextStatus, reason, actor } = params;
  const grant = state.userBadges.find((g) => g.id === grantId);
  if (!grant) return null;

  grant.status = nextStatus;
  if (nextStatus === 'active') grant.approvalState = 'approved';
  if (nextStatus === 'revoked' || nextStatus === 'suspended') {
    grant.revokedReason = reason;
    grant.revokedAt = new Date().toISOString();
  }

  const profile = state.userProfiles.find((u) => u.userId === grant.userId);
  if (profile) recalculateUserLevel(profile, state);

  const badge = state.badges.find((b) => b.id === grant.badgeId);
  appendAuditLog(state, {
    actor,
    action:
      nextStatus === 'revoked'
        ? 'reward_revoked'
        : nextStatus === 'suspended'
        ? 'reward_suspended'
        : 'reward_restored',
    entityType: 'user_badge',
    entityId: grant.id,
    targetUserId: grant.userId,
    summary: `تغییر وضعیت نشان «${badge?.title || grant.badgeId}» برای ${profile?.fullName || grant.userId} به «${nextStatus}» (${reason})`,
  });

  return grant;
}

export function adjustPointsManually(params: {
  state: GamificationDatabaseSnapshot;
  userId: string;
  pointTypeId: string;
  amount: number;
  reason: string;
  actor: string;
}): PointLedgerEntry | null {
  const { state, userId, pointTypeId, amount, reason, actor } = params;
  if (!amount || !reason.trim()) return null;

  const profile = state.userProfiles.find((u) => u.userId === userId);
  const pt = state.pointTypes.find((p) => p.id === pointTypeId || p.code === pointTypeId);
  if (!profile || !pt) return null;

  const entry: PointLedgerEntry = {
    id: makeId('led'),
    userId,
    pointTypeId: pt.id,
    amount,
    entryType: 'manual_adjust',
    status: 'active',
    reason: reason.trim(),
    sourceType: 'manual',
    createdBy: actor,
    createdAt: new Date().toISOString(),
  };

  state.pointLedger.unshift(entry);
  recalculateUserLevel(profile, state);

  appendAuditLog(state, {
    actor,
    action: 'manual_points',
    entityType: 'point_ledger',
    entityId: entry.id,
    targetUserId: userId,
    summary: `تعدیل دستی ${amount > 0 ? `+${amount}` : amount} ${pt.title} برای ${profile.fullName}: ${reason}`,
  });

  return entry;
}

export function reversePointLedgerEntry(params: {
  state: GamificationDatabaseSnapshot;
  ledgerEntryId: string;
  reason: string;
  actor: string;
}): PointLedgerEntry | null {
  const { state, ledgerEntryId, reason, actor } = params;
  const target = state.pointLedger.find((l) => l.id === ledgerEntryId);
  if (!target || target.status === 'revoked') return null;

  target.status = 'revoked';
  const reversal: PointLedgerEntry = {
    id: makeId('led'),
    userId: target.userId,
    pointTypeId: target.pointTypeId,
    amount: -target.amount,
    entryType: 'reversal',
    status: 'active',
    reason: `لغو/اصلاح تراکنش: ${reason}`,
    sourceType: 'reversal',
    reversedEntryId: target.id,
    createdBy: actor,
    createdAt: new Date().toISOString(),
  };
  state.pointLedger.unshift(reversal);

  const profile = state.userProfiles.find((u) => u.userId === target.userId);
  if (profile) recalculateUserLevel(profile, state);

  appendAuditLog(state, {
    actor,
    action: 'reward_revoked',
    entityType: 'point_ledger',
    entityId: target.id,
    targetUserId: target.userId,
    summary: `لغو تراکنش امتیاز (${target.amount}) با دلیل: ${reason}`,
  });

  return reversal;
}

// ----------------------------------------------------------------------------
// Analytics Module
// ----------------------------------------------------------------------------
export function computeGamificationAnalytics(
  state: GamificationDatabaseSnapshot
): GamificationAnalyticsSummary {
  const totalUsers = state.userProfiles.length;
  const activeMissionUserIds = new Set(
    state.userMissions
      .filter((um) => um.status === 'in_progress' || um.status === 'completed')
      .map((um) => um.userId)
  );

  const totalPointsAwarded: Record<string, number> = {};
  const ptCodeById = new Map(state.pointTypes.map((p) => [p.id, p.code]));
  for (const pt of state.pointTypes) totalPointsAwarded[pt.code] = 0;
  for (const entry of state.pointLedger) {
    if (entry.status !== 'active' || entry.amount <= 0) continue;
    const code = ptCodeById.get(entry.pointTypeId) || entry.pointTypeId;
    totalPointsAwarded[code] = (totalPointsAwarded[code] || 0) + entry.amount;
  }

  const totalBadgesGranted = state.userBadges.filter((ub) => ub.status === 'active').length;

  let totalCollaborations = 0;
  let totalVerifiedCollaborations = 0;
  let totalAcceptedConnections = 0;
  let personalDone = 0;
  let educationDone = 0;
  let skillsDone = 0;
  let envsDone = 0;
  let activityIdDone = 0;

  for (const u of state.userProfiles) {
    totalCollaborations += u.collaborations.length;
    totalVerifiedCollaborations += u.collaborations.filter(
      (c) => c.status === 'mutually_verified' && c.initiatorConfirmed && c.counterpartyConfirmed
    ).length;
    totalAcceptedConnections += u.connections.filter((c) => c.status === 'accepted').length;

    if (u.personalIdentityStatus === 'verified') personalDone += 1;
    if (u.educationStatus === 'verified' || Boolean(u.educationLevel)) educationDone += 1;
    if (u.skills.some((s) => s.verificationStatus === 'verified')) skillsDone += 1;
    if (u.environmentsVerified > 0) envsDone += 1;
    if (
      u.activityProfileCompleted ||
      u.organizations.some(
        (o) =>
          o.membershipStatus === 'confirmed_by_org_manager' ||
          o.membershipStatus === 'verified_org_role' ||
          o.verificationStatus === 'verified'
      )
    ) {
      activityIdDone += 1;
    }
  }

  const pct = (n: number) => (totalUsers > 0 ? Math.round((n / totalUsers) * 100) : 0);

  const missionStats = state.missions.map((m) => {
    const records = state.userMissions.filter((um) => um.missionId === m.id);
    const completed = records.filter((r) => r.status === 'completed').length;
    const inProgress = records.filter((r) => r.status === 'in_progress').length;
    const denom = Math.max(totalUsers, records.length, 1);
    return {
      missionId: m.id,
      title: m.displayTitle,
      engine: m.engine,
      inProgress,
      completed,
      completionRate: Math.round((completed / denom) * 100),
    };
  });

  const topBadges = state.badges
    .map((b) => ({
      badgeId: b.id,
      title: b.title,
      category: b.category,
      holdersCount: state.userBadges.filter((ub) => ub.badgeId === b.id && ub.status === 'active')
        .length,
    }))
    .sort((a, b) => b.holdersCount - a.holdersCount);

  const campaignStats = state.campaigns.map((c: GamificationCampaign) => {
    const missionSet = new Set(c.missionIds);
    const participantSet = new Set<string>();
    let completions = 0;
    for (const um of state.userMissions) {
      if (!missionSet.has(um.missionId)) continue;
      if (um.status === 'in_progress' || um.status === 'completed') participantSet.add(um.userId);
      if (um.status === 'completed') completions += 1;
    }
    const goal = Math.max(1, c.goalCompletions || 10);
    return {
      campaignId: c.id,
      title: c.title,
      status: c.status,
      participants: participantSet.size,
      completions,
      goalCompletions: c.goalCompletions,
      effectivenessPercent: Math.min(100, Math.round((completions / goal) * 100)),
    };
  });

  const levelDistribution = [...state.levels]
    .sort((a, b) => a.rank - b.rank)
    .map((lvl) => ({
      levelId: lvl.id,
      title: lvl.title,
      rank: lvl.rank,
      usersCount: state.userProfiles.filter((u) => u.currentLevelId === lvl.id).length,
    }));

  const pathStats = (state.progressionPaths || []).map((p) => {
    const recs = (state.userPathProgress || []).filter((up) => up.pathId === p.id);
    const avgProgressPercent =
      recs.length > 0
        ? Math.round(recs.reduce((s, r) => s + r.progressPercent, 0) / recs.length)
        : 0;
    return {
      pathId: p.id,
      title: p.title,
      avgProgressPercent,
      completedCount: recs.filter((r) => r.isCompleted).length,
    };
  });

  const servicePathStats = (state.servicePaths || []).map((sp) => {
    const recs = (state.userServicePaths || []).filter((r) => r.servicePathId === sp.id);
    return {
      servicePathId: sp.id,
      title: sp.title,
      inProgress: recs.filter((r) => r.lifecycleState === 'gamification_in_progress').length,
      gamificationCompleted: recs.filter(
        (r) =>
          r.lifecycleState === 'gamification_completed' ||
          r.lifecycleState === 'service_requested' ||
          r.lifecycleState === 'official_review_in_progress'
      ).length,
      officiallyApproved: recs.filter((r) => r.lifecycleState === 'approved').length,
      activated: recs.filter((r) => r.lifecycleState === 'service_activated').length,
    };
  });

  return {
    totalUsers,
    activeMissionUsers: activeMissionUserIds.size,
    totalPointsAwarded,
    totalBadgesGranted,
    totalVerifiedCollaborations,
    totalCollaborations,
    totalAcceptedConnections,
    openFraudAlerts: state.fraudAlerts.filter((f) => !f.resolved).length,
    averageGeneralPathProgress: pathStats[0]?.avgProgressPercent || 0,
    identityCompletionRates: {
      personal: pct(personalDone),
      education: pct(educationDone),
      skills: pct(skillsDone),
      environments: pct(envsDone),
      activityIdentity: pct(activityIdDone),
    },
    missionStats,
    topBadges,
    campaignStats,
    levelDistribution,
    pathStats,
    servicePathStats,
  };
}

/** Re-evaluate all missions, paths, service paths, badges, and levels for all users */
export function syncAllUsersProgress(state: GamificationDatabaseSnapshot): void {
  for (const profile of state.userProfiles) {
    evaluateMissionsForUser(profile, state, 'verified');
    evaluateProgressionPathsForUser(profile, state, 'verified');
    evaluateServicePathsForUser(profile, state, 'verified');
    evaluateBadgesForUser(profile, state, 'verified');
    recalculateUserLevel(profile, state);
  }
}
