import express from 'express';
import {
  adjustPointsManually,
  appendAuditLog,
  approvePendingMissionByAdmin,
  computeGamificationAnalytics,
  confirmFeedbackByRecipient,
  confirmOrgMembershipByManager,
  decideServicePathOfficialStatus,
  dryRunRule,
  evaluateOrVerifySingleSkill,
  explainBadgeEligibility,
  processGamificationEvent,
  recalculateUserLevel,
  reversePointLedgerEntry,
  simulateAdminScenario,
  submitFeedbackWithValidation,
  submitServicePathOfficialRequest,
  syncAllUsersProgress,
  updateBadgeGrantStatus,
} from '../../src/gamification/engine';
import {
  advanceMultiRoleCollabParticipant,
  reviewSkillRoadmapMission,
  simulateSkillRoadmapAction,
  submitSkillRoadmapMission,
  validateSkillRoadmapWeights,
} from '../../src/gamification/skill-roadmap-engine';
import {
  AudienceSegment,
  BadgeChain,
  EventDefinition,
  GamificationBadge,
  GamificationCampaign,
  GamificationLevel,
  GamificationMission,
  GamificationRewardDefinition,
  GamificationRule,
  MultiRoleCollaborationMission,
  MultiRoleCollabStage,
  OrgMembershipVerificationStatus,
  PointType,
  ProgressionPath,
  RewardGrantStatus,
  ServicePath,
  ServicePathLifecycleState,
  SkillMissionAttachment,
  SkillProficiencyLevel,
  SkillRoadmap,
  SkillVerificationMethod,
  TrustTier,
  UserCollaborationRecord,
  UserConnectionRecord,
  UserFeedbackRecord,
  UserGamificationProfile,
  UserOrganizationMembership,
  UserSkillRecord,
} from '../../src/gamification/types';
import { GamificationSqliteRepository, getGamificationRepository } from './database';
import { getCoreDatabase } from '../database/core';
import { requireAccess, resolveCallerIdentity } from '../auth/access-matrix';
import { sendError, sendInternalError } from '../http/response';

// ============================================================================
// Express REST API Router for Gamification Engine (/api/gamification/*)
// ============================================================================

export function createGamificationRouter(repo?: GamificationSqliteRepository): express.Router {
  const router = express.Router();
  const db = repo || getGamificationRepository();

  const saveAndRespond = (res: express.Response, extra: Record<string, unknown> = {}) => {
    const snap = db.getSnapshot();
    db.saveSnapshot(snap);
    return res.json({ ok: true, ...extra, snapshot: snap });
  };

  // Full Snapshot + Analytics
  router.get('/state', (_req, res) => {
    const snap = db.getSnapshot();
    res.json({
      ok: true,
      snapshot: snap,
      analytics: computeGamificationAnalytics(snap),
    });
  });

  router.get('/analytics', (_req, res) => {
    const snap = db.getSnapshot();
    res.json({ ok: true, analytics: computeGamificationAnalytics(snap) });
  });

  router.post('/reset-seed', (_req, res) => {
    const snap = db.resetToSeed();
    res.json({ ok: true, snapshot: snap, analytics: computeGamificationAnalytics(snap) });
  });

  // --------------------------------------------------------------------------
  // Upsert / Delete Generic CRUD for All Configurable Entities (Zero Hardcoding)
  // --------------------------------------------------------------------------
  const upsertById = <T extends { id: string }>(
    list: T[],
    item: T,
    entityType: string,
    actor: string,
    label: string
  ) => {
    const snap = db.getSnapshot();
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx >= 0) {
      list[idx] = item;
      appendAuditLog(snap, {
        actor,
        action: 'entity_updated',
        entityType,
        entityId: item.id,
        summary: `ویرایش ${label}`,
      });
    } else {
      list.unshift(item);
      appendAuditLog(snap, {
        actor,
        action: 'entity_created',
        entityType,
        entityId: item.id,
        summary: `ایجاد ${label}`,
      });
    }
  };

  // Point Types
  router.post('/point-types', (req, res) => {
    const item = req.body.item as PointType;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات نوع امتیاز ناقص است.');
    upsertById(db.getSnapshot().pointTypes, item, 'point_type', actor, `نوع امتیاز «${item.title}»`);
    return saveAndRespond(res);
  });

  router.delete('/point-types/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.pointTypes = snap.pointTypes.filter((p) => p.id !== req.params.id);
    appendAuditLog(snap, {
      actor: String(req.query.actor || 'مدیر سامانه'),
      action: 'entity_deleted',
      entityType: 'point_type',
      entityId: req.params.id,
      summary: `حذف نوع امتیاز ${req.params.id}`,
    });
    return saveAndRespond(res);
  });

  // Badges
  router.post('/badges', (req, res) => {
    const item = req.body.item as GamificationBadge;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات نشان ناقص است.');
    upsertById(db.getSnapshot().badges, item, 'badge', actor, `نشان «${item.title}»`);
    syncAllUsersProgress(db.getSnapshot());
    return saveAndRespond(res);
  });

  router.delete('/badges/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.badges = snap.badges.filter((b) => b.id !== req.params.id);
    appendAuditLog(snap, {
      actor: String(req.query.actor || 'مدیر سامانه'),
      action: 'entity_deleted',
      entityType: 'badge',
      entityId: req.params.id,
      summary: `حذف نشان ${req.params.id}`,
    });
    return saveAndRespond(res);
  });

  // Badge Chains
  router.post('/badge-chains', (req, res) => {
    const item = req.body.item as BadgeChain;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات زنجیره نشان ناقص است.');
    upsertById(db.getSnapshot().badgeChains, item, 'badge_chain', actor, `زنجیره نشان «${item.title}»`);
    return saveAndRespond(res);
  });

  // Levels
  router.post('/levels', (req, res) => {
    const item = req.body.item as GamificationLevel;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات سطح ناقص است.');
    upsertById(db.getSnapshot().levels, item, 'level', actor, `سطح «${item.title}»`);
    db.getSnapshot().levels.sort((a, b) => a.rank - b.rank);
    for (const u of db.getSnapshot().userProfiles) {
      recalculateUserLevel(u, db.getSnapshot());
    }
    return saveAndRespond(res);
  });

  router.delete('/levels/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.levels = snap.levels.filter((l) => l.id !== req.params.id);
    for (const u of snap.userProfiles) recalculateUserLevel(u, snap);
    return saveAndRespond(res);
  });

  // Missions
  router.post('/missions', (req, res) => {
    const item = req.body.item as GamificationMission;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.displayTitle) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات مأموریت ناقص است.');
    upsertById(db.getSnapshot().missions, item, 'mission', actor, `مأموریت «${item.displayTitle}»`);
    syncAllUsersProgress(db.getSnapshot());
    return saveAndRespond(res);
  });

  router.delete('/missions/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.missions = snap.missions.filter((m) => m.id !== req.params.id);
    return saveAndRespond(res);
  });

  // Rules (with Automatic Immutable Versioning!)
  router.post('/rules', (req, res) => {
    const item = req.body.item as GamificationRule;
    const actor = String(req.body.actor || 'مدیر سامانه');
    const changeNote = String(req.body.changeNote || 'ذخیره و انتشار نسخه جدید قانون');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات قانون ناقص است.');

    const snap = db.getSnapshot();
    const existingIdx = snap.rules.findIndex((r) => r.id === item.id);
    const nextVersion = existingIdx >= 0 ? (snap.rules[existingIdx].version || 1) + 1 : 1;
    const now = new Date().toISOString();
    const versionedRule: GamificationRule = {
      ...item,
      version: nextVersion,
      updatedAt: now,
      createdAt: existingIdx >= 0 ? snap.rules[existingIdx].createdAt : item.createdAt || now,
    };

    if (existingIdx >= 0) {
      snap.rules[existingIdx] = versionedRule;
    } else {
      snap.rules.unshift(versionedRule);
    }

    snap.ruleVersions.unshift({
      id: `rv-${versionedRule.id}-v${nextVersion}-${Date.now()}`,
      ruleId: versionedRule.id,
      version: nextVersion,
      snapshot: JSON.parse(JSON.stringify(versionedRule)) as GamificationRule,
      changeNote,
      publishedBy: actor,
      publishedAt: now,
    });

    appendAuditLog(snap, {
      actor,
      action: 'rule_published',
      entityType: 'rule',
      entityId: versionedRule.id,
      summary: `ثبت نسخه ${nextVersion} قانون «${versionedRule.title}» (${changeNote})`,
    });

    return saveAndRespond(res, { rule: versionedRule });
  });

  router.delete('/rules/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.rules = snap.rules.filter((r) => r.id !== req.params.id);
    return saveAndRespond(res);
  });

  // Dry-Run Rule Simulator (NO mutation!)
  router.post('/rules/dry-run', (req, res) => {
    const rule = req.body.rule as GamificationRule;
    const sampleEventType = req.body.sampleEventType as string | undefined;
    if (!rule) return sendError(res, 400, 'VALIDATION_ERROR', 'قانون برای اجرای آزمایشی ارسال نشده است.');
    const report = dryRunRule(rule, db.getSnapshot(), sampleEventType);
    return res.json({ ok: true, report });
  });

  // Reusable Rewards Catalog
  router.post('/rewards', (req, res) => {
    const item = req.body.item as GamificationRewardDefinition;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات پاداش ناقص است.');
    upsertById(db.getSnapshot().rewards, item, 'reward', actor, `پاداش «${item.title}»`);
    return saveAndRespond(res);
  });

  router.delete('/rewards/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.rewards = snap.rewards.filter((r) => r.id !== req.params.id);
    return saveAndRespond(res);
  });

  // Extensible Event Definitions
  router.post('/event-definitions', (req, res) => {
    const item = req.body.item as EventDefinition;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.code) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات رویداد ناقص است.');
    upsertById(db.getSnapshot().eventDefinitions, item, 'event_definition', actor, `رویداد «${item.title}»`);
    return saveAndRespond(res);
  });

  // Audiences
  router.post('/audiences', (req, res) => {
    const item = req.body.item as AudienceSegment;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات گروه هدف ناقص است.');
    upsertById(db.getSnapshot().audiences, item, 'audience', actor, `گروه هدف «${item.title}»`);
    return saveAndRespond(res);
  });

  router.delete('/audiences/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.audiences = snap.audiences.filter((a) => a.id !== req.params.id);
    return saveAndRespond(res);
  });

  // Campaigns
  router.post('/campaigns', (req, res) => {
    const item = req.body.item as GamificationCampaign;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات کمپین ناقص است.');
    upsertById(db.getSnapshot().campaigns, item, 'campaign', actor, `کمپین «${item.title}»`);
    return saveAndRespond(res);
  });

  router.delete('/campaigns/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.campaigns = snap.campaigns.filter((c) => c.id !== req.params.id);
    return saveAndRespond(res);
  });

  // --------------------------------------------------------------------------
  // Event Ingestion & Real-Time Processing
  // --------------------------------------------------------------------------
  router.post('/events/emit', (req, res) => {
    const { userId, eventType, trustTier, payload, idempotencyKey } = req.body as {
      userId: string;
      eventType: string;
      trustTier?: TrustTier;
      payload?: Record<string, unknown>;
      idempotencyKey?: string;
    };
    if (!userId || !eventType) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر و نوع رویداد الزامی است.');
    }
    const result = processGamificationEvent({
      state: db.getSnapshot(),
      userId,
      eventType,
      trustTier,
      payload,
      idempotencyKey,
    });
    return saveAndRespond(res, { result });
  });

  // --------------------------------------------------------------------------
  // User 5-Dimension Profile Upsert & Domain Engine Actions
  // --------------------------------------------------------------------------
  router.post('/users/sync', (req, res) => {
    const incoming = req.body.profile as UserGamificationProfile;
    if (!incoming?.userId) return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر الزامی است.');
    const snap = db.getSnapshot();
    const idx = snap.userProfiles.findIndex((u) => u.userId === incoming.userId);
    if (idx >= 0) {
      // Preserve gamification-specific domain subcollections unless explicitly replaced
      const prev = snap.userProfiles[idx];
      snap.userProfiles[idx] = {
        ...prev,
        ...incoming,
        skills: incoming.skills?.length ? incoming.skills : prev.skills,
        organizations: incoming.organizations?.length ? incoming.organizations : prev.organizations,
        connections: incoming.connections?.length ? incoming.connections : prev.connections,
        collaborations: incoming.collaborations?.length ? incoming.collaborations : prev.collaborations,
        referrals: incoming.referrals?.length ? incoming.referrals : prev.referrals,
        unlockedCapabilities: Array.from(new Set([...prev.unlockedCapabilities, ...(incoming.unlockedCapabilities || [])])),
        specialTitles: Array.from(new Set([...prev.specialTitles, ...(incoming.specialTitles || [])])),
        eventInvitations: Array.from(new Set([...prev.eventInvitations, ...(incoming.eventInvitations || [])])),
        unlockedMissionIds: Array.from(new Set([...prev.unlockedMissionIds, ...(incoming.unlockedMissionIds || [])])),
      };
    } else {
      snap.userProfiles.unshift(incoming);
    }
    syncAllUsersProgress(snap);
    return saveAndRespond(res);
  });

  // Engine 2: Skill Add / Self-Assess / Submit Evidence / Verify
  router.post('/users/:userId/skills', (req, res) => {
    const snap = db.getSnapshot();
    const profile = snap.userProfiles.find((u) => u.userId === req.params.userId);
    if (!profile) return sendError(res, 404, 'NOT_FOUND', 'کاربر یافت نشد.');

    const { skill, eventType, trustTier } = req.body as {
      skill: UserSkillRecord;
      eventType?: string;
      trustTier?: TrustTier;
    };
    const idx = profile.skills.findIndex((s) => s.skillId === skill.skillId || s.id === skill.id);
    if (idx >= 0) {
      profile.skills[idx] = skill;
    } else {
      profile.skills.unshift(skill);
    }
    if (skill.roleId && !profile.primaryRoleIds.includes(skill.roleId)) {
      profile.primaryRoleIds.push(skill.roleId);
    }

    const result = processGamificationEvent({
      state: snap,
      userId: profile.userId,
      eventType: eventType || (skill.verificationStatus === 'verified' ? 'SkillVerified' : 'SkillAdded'),
      trustTier:
        trustTier ||
        (skill.verificationStatus === 'verified'
          ? 'verified'
          : skill.verificationStatus === 'documented'
          ? 'documented'
          : 'self_declared'),
      payload: {
        skillId: skill.skillId,
        skillTitle: skill.skillTitle,
        declaredLevel: skill.declaredLevel,
        verifiedLevel: skill.verifiedLevel,
      },
      idempotencyKey: `${eventType || 'SkillUpdate'}::${profile.userId}::${skill.skillId}::${skill.verificationStatus}::${skill.verifiedLevel}::${skill.evidenceItems.length}`,
    });

    return saveAndRespond(res, { result });
  });

  // Engine 3: Organization / Group Join or Verify
  router.post('/users/:userId/organizations', (req, res) => {
    const snap = db.getSnapshot();
    const profile = snap.userProfiles.find((u) => u.userId === req.params.userId);
    if (!profile) return sendError(res, 404, 'NOT_FOUND', 'کاربر یافت نشد.');

    const { org, activityIdentityMode } = req.body as {
      org: UserOrganizationMembership;
      activityIdentityMode?: UserGamificationProfile['activityIdentityMode'];
    };
    if (activityIdentityMode) profile.activityIdentityMode = activityIdentityMode;
    profile.activityProfileCompleted = true;

    const idx = profile.organizations.findIndex((o) => o.id === org.id);
    if (idx >= 0) profile.organizations[idx] = org;
    else profile.organizations.unshift(org);

    const isVerified = org.verificationStatus === 'verified';
    const result = processGamificationEvent({
      state: snap,
      userId: profile.userId,
      eventType: isVerified ? 'OrganizationVerified' : 'GroupJoined',
      trustTier: isVerified ? 'verified' : 'self_declared',
      payload: { orgId: org.id, orgName: org.name, role: org.role },
      idempotencyKey: `org::${profile.userId}::${org.id}::${org.verificationStatus}`,
    });

    return saveAndRespond(res, { result });
  });

  // Engine 4: Connection Create / Accept
  router.post('/users/:userId/connections', (req, res) => {
    const snap = db.getSnapshot();
    const profile = snap.userProfiles.find((u) => u.userId === req.params.userId);
    if (!profile) return sendError(res, 404, 'NOT_FOUND', 'کاربر یافت نشد.');

    const connection = req.body.connection as UserConnectionRecord;
    const idx = profile.connections.findIndex((c) => c.id === connection.id || c.peerUserId === connection.peerUserId);
    if (idx >= 0) profile.connections[idx] = connection;
    else profile.connections.unshift(connection);

    const result = processGamificationEvent({
      state: snap,
      userId: profile.userId,
      eventType: 'ConnectionCreated',
      trustTier: connection.status === 'accepted' ? 'real_verified_outcome' : 'self_declared',
      payload: {
        peerUserId: connection.peerUserId,
        status: connection.status,
        isComplementarySkill: connection.isComplementarySkill,
      },
      idempotencyKey: `conn::${profile.userId}::${connection.peerUserId}::${connection.status}`,
    });

    return saveAndRespond(res, { result });
  });

  // Engine 5: Collaborations & Mutual Services (Two-Party Confirmation!)
  router.post('/users/:userId/collaborations', (req, res) => {
    const snap = db.getSnapshot();
    const profile = snap.userProfiles.find((u) => u.userId === req.params.userId);
    if (!profile) return sendError(res, 404, 'NOT_FOUND', 'کاربر یافت نشد.');

    const collab = req.body.collaboration as UserCollaborationRecord;
    const idx = profile.collaborations.findIndex((c) => c.id === collab.id);
    if (idx >= 0) profile.collaborations[idx] = collab;
    else profile.collaborations.unshift(collab);

    const isMutuallyVerified =
      collab.status === 'mutually_verified' &&
      collab.initiatorConfirmed &&
      collab.counterpartyConfirmed &&
      Boolean(collab.outcomeSummary?.trim());

    const eventType = isMutuallyVerified
      ? 'CollaborationVerified'
      : collab.type === 'service_offered'
      ? 'ServiceOffered'
      : collab.type === 'service_received'
      ? 'ServiceReceived'
      : 'CollaborationStarted';

    const result = processGamificationEvent({
      state: snap,
      userId: profile.userId,
      eventType,
      trustTier: isMutuallyVerified ? 'real_verified_outcome' : 'documented',
      payload: {
        collaborationId: collab.id,
        counterpartyUserId: collab.counterpartyUserId,
        counterpartyConfirmed: collab.counterpartyConfirmed,
        qualityRating: collab.qualityRating,
      },
      idempotencyKey: `collab::${profile.userId}::${collab.id}::${collab.status}::${collab.counterpartyConfirmed}`,
    });

    return saveAndRespond(res, { result });
  });

  // --------------------------------------------------------------------------
  // Admin Controls: Explainability, Manual Points, Revocation, Suspension, Fraud
  // --------------------------------------------------------------------------
  router.get('/explain/badge/:userId/:badgeId', (req, res) => {
    const explanation = explainBadgeEligibility(
      req.params.userId,
      req.params.badgeId,
      db.getSnapshot()
    );
    if (!explanation) return sendError(res, 404, 'NOT_FOUND', 'کاربر یا نشان یافت نشد.');
    return res.json({ ok: true, explanation });
  });

  router.post('/points/manual-adjust', (req, res) => {
    const { userId, pointTypeId, amount, reason, actor } = req.body as {
      userId: string;
      pointTypeId: string;
      amount: number;
      reason: string;
      actor?: string;
    };
    const entry = adjustPointsManually({
      state: db.getSnapshot(),
      userId,
      pointTypeId,
      amount: Number(amount),
      reason,
      actor: actor || 'مدیر سامانه',
    });
    if (!entry) return sendError(res, 400, 'VALIDATION_ERROR', 'تعدیل دستی امتیاز نامعتبر است (دلیل و کاربر الزامی است).');
    return saveAndRespond(res, { entry });
  });

  router.post('/points/reverse', (req, res) => {
    const { ledgerEntryId, reason, actor } = req.body as {
      ledgerEntryId: string;
      reason: string;
      actor?: string;
    };
    const reversal = reversePointLedgerEntry({
      state: db.getSnapshot(),
      ledgerEntryId,
      reason: reason || 'ابطال رویداد توسط مدیر',
      actor: actor || 'مدیر سامانه',
    });
    if (!reversal) return sendError(res, 400, 'VALIDATION_ERROR', 'تراکنش قابل لغو یافت نشد.');
    return saveAndRespond(res, { reversal });
  });

  // Revoke/deactivate points linked to a deleted activity card (owner or admin)
  router.post(
    '/activity-card-deleted',
    requireAccess('authenticated_user', () => getCoreDatabase()),
    (req, res) => {
      const caller = resolveCallerIdentity(req, getCoreDatabase());
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        cardId?: string;
        caseId?: string;
        cardTitle?: string;
        remainingActiveCardsCount?: number;
        userId?: string;
      };
      const cardId = String(body.cardId || '').trim();
      const caseId = String(body.caseId || '').trim();
      const cardTitle = String(body.cardTitle || '').trim();
      const remainingActiveCardsCount = Number(body.remainingActiveCardsCount ?? 0);
      if (!cardId) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کارت فعالیت الزامی است.');
      }

      const snap = db.getSnapshot();
      const callerPhoneDigits = String(caller.phone || '').replace(/\D/g, '');
      const requestedUserId = caller.isAdmin && body.userId ? String(body.userId).trim() : '';
      const matchingUserIds = new Set<string>();
      if (requestedUserId) {
        matchingUserIds.add(requestedUserId);
      } else {
        for (const u of snap.userProfiles) {
          const uid = String(u.userId || '');
          if (
            (callerPhoneDigits && uid.includes(callerPhoneDigits)) ||
            (caller.phone && uid === `live-${caller.phone}`)
          ) {
            matchingUserIds.add(uid);
          }
        }
        if (caller.phone) {
          matchingUserIds.add(`live-${caller.phone}`);
          matchingUserIds.add(caller.phone);
        }
      }

      const reasonLabel = cardTitle
        ? `حذف کارت فعالیت «${cardTitle}» توسط کاربر`
        : `حذف کارت فعالیت (${cardId}) توسط کاربر`;
      const actorLabel = caller.phone || 'کاربر';

      const targetEntries = snap.pointLedger.filter((entry) => {
        if (entry.status !== 'active' || entry.amount <= 0) return false;
        if (matchingUserIds.size > 0 && !matchingUserIds.has(entry.userId)) return false;

        const haystack = `${entry.sourceId || ''} ${entry.reason || ''}`;
        if (cardId && haystack.includes(cardId)) return true;
        if (caseId && haystack.includes(caseId)) return true;

        if (
          remainingActiveCardsCount <= 0 &&
          (entry.reason.includes('ثبت اولین فعالیت') ||
            entry.sourceId === 'FirstActivityRegistered' ||
            (entry.sourceId && entry.sourceId.includes('FirstActivityRegistered')))
        ) {
          return true;
        }
        return false;
      });

      let reversedCount = 0;
      let reversedPointsTotal = 0;
      for (const entry of targetEntries) {
        const rev = reversePointLedgerEntry({
          state: snap,
          ledgerEntryId: entry.id,
          reason: reasonLabel,
          actor: actorLabel,
        });
        if (rev) {
          reversedCount += 1;
          reversedPointsTotal += entry.amount;
        }
      }

      if (remainingActiveCardsCount <= 0 && matchingUserIds.size > 0) {
        snap.eventLog = snap.eventLog.filter(
          (ev) =>
            !(
              ev.eventType === 'FirstActivityRegistered' &&
              matchingUserIds.has(ev.userId)
            )
        );
      }

      syncAllUsersProgress(snap);
      return saveAndRespond(res, { reversedCount, reversedPointsTotal });
    }
  );

  router.post('/user-badges/:grantId/status', (req, res) => {
    const { nextStatus, reason, actor } = req.body as {
      nextStatus: RewardGrantStatus;
      reason: string;
      actor?: string;
    };
    const grant = updateBadgeGrantStatus({
      state: db.getSnapshot(),
      grantId: req.params.grantId,
      nextStatus,
      reason: reason || 'تغییر وضعیت توسط مدیر',
      actor: actor || 'مدیر سامانه',
    });
    if (!grant) return sendError(res, 404, 'NOT_FOUND', 'سابقه اعطای نشان یافت نشد.');
    return saveAndRespond(res, { grant });
  });

  router.post('/fraud-alerts/:id/resolve', (req, res) => {
    const snap = db.getSnapshot();
    const alert = snap.fraudAlerts.find((f) => f.id === req.params.id);
    if (!alert) return sendError(res, 404, 'NOT_FOUND', 'هشدار یافت نشد.');
    alert.resolved = true;
    return saveAndRespond(res);
  });

  // --------------------------------------------------------------------------
  // Progression Paths, Service Paths, Feedback, Approvals & Simulation
  // --------------------------------------------------------------------------
  router.post('/progression-paths', (req, res) => {
    const item = req.body.item as ProgressionPath;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات مسیر پیشرفت ناقص است.');
    upsertById(db.getSnapshot().progressionPaths, item, 'progression_path', actor, `مسیر «${item.title}»`);
    syncAllUsersProgress(db.getSnapshot());
    return saveAndRespond(res);
  });

  router.delete('/progression-paths/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.progressionPaths = snap.progressionPaths.filter((p) => p.id !== req.params.id);
    return saveAndRespond(res);
  });

  router.post('/service-paths', (req, res) => {
    const item = req.body.item as ServicePath;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات مسیر خدمت ناقص است.');
    upsertById(db.getSnapshot().servicePaths, item, 'service_path', actor, `مسیر اختصاصی خدمت «${item.title}»`);
    syncAllUsersProgress(db.getSnapshot());
    return saveAndRespond(res);
  });

  router.delete('/service-paths/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.servicePaths = snap.servicePaths.filter((s) => s.id !== req.params.id);
    return saveAndRespond(res);
  });

  router.post('/service-paths/request', (req, res) => {
    const { userId, servicePathId, documents } = req.body as {
      userId: string;
      servicePathId: string;
      documents?: Array<{ title: string; urlOrNote: string }>;
    };
    const result = submitServicePathOfficialRequest({
      state: db.getSnapshot(),
      userId,
      servicePathId,
      documents: documents || [],
    });
    if (!result.ok) return sendError(res, 400, 'VALIDATION_ERROR', result.error || 'درخواست نامعتبر است.');
    return saveAndRespond(res, { record: result.record });
  });

  router.post('/service-paths/decide', (req, res) => {
    const { recordId, nextState, reviewNote, actor } = req.body as {
      recordId: string;
      nextState: Extract<
        ServicePathLifecycleState,
        'official_review_in_progress' | 'approved' | 'rejected' | 'service_activated'
      >;
      reviewNote: string;
      actor?: string;
    };
    const record = decideServicePathOfficialStatus({
      state: db.getSnapshot(),
      recordId,
      nextState,
      reviewNote: reviewNote || 'تصمیم مستقل مرجع رسمی',
      actor: actor || 'مرجع تأیید رسمی',
    });
    if (!record) return sendError(res, 404, 'NOT_FOUND', 'درخواست مسیر خدمت یافت نشد.');
    return saveAndRespond(res, { record });
  });

  router.post('/feedback/submit', (req, res) => {
    const { fromUserId, toUserId, text, category, autoConfirmRecipient } = req.body as {
      fromUserId: string;
      toUserId: string;
      text: string;
      category?: UserFeedbackRecord['category'];
      autoConfirmRecipient?: boolean;
    };
    const result = submitFeedbackWithValidation({
      state: db.getSnapshot(),
      fromUserId,
      toUserId,
      text: text || '',
      category: category || 'general',
      autoConfirmRecipient,
    });
    if (!result.ok) return sendError(res, 400, 'VALIDATION_ERROR', result.error || 'درخواست نامعتبر است.');
    return saveAndRespond(res, { result });
  });

  router.post('/feedback/confirm', (req, res) => {
    const { feedbackId, recipientUserId } = req.body as {
      feedbackId: string;
      recipientUserId: string;
    };
    const result = confirmFeedbackByRecipient({
      state: db.getSnapshot(),
      feedbackId,
      recipientUserId,
    });
    if (!result.ok) return sendError(res, 400, 'VALIDATION_ERROR', 'بازخورد معتبر برای تأیید یافت نشد.');
    return saveAndRespond(res, { result });
  });

  router.post('/approvals/skill', (req, res) => {
    const { userId, skillRecordId, nextStatus, verifiedLevel, method, evaluatorName } = req.body as {
      userId: string;
      skillRecordId: string;
      nextStatus: 'evaluated' | 'verified' | 'rejected';
      verifiedLevel: 0 | SkillProficiencyLevel;
      method: SkillVerificationMethod;
      evaluatorName?: string;
    };
    const result = evaluateOrVerifySingleSkill({
      state: db.getSnapshot(),
      userId,
      skillRecordId,
      nextStatus,
      verifiedLevel,
      method: method || 'expert_review',
      evaluatorName: evaluatorName || 'ارزیاب تخصصی اشراق',
    });
    if (!result.ok) return sendError(res, 404, 'NOT_FOUND', 'مهارت موردنظر یافت نشد.');
    return saveAndRespond(res, { result });
  });

  router.post('/approvals/organization', (req, res) => {
    const { userId, orgId, nextStatus, managerName } = req.body as {
      userId: string;
      orgId: string;
      nextStatus: OrgMembershipVerificationStatus;
      managerName?: string;
    };
    const ok = confirmOrgMembershipByManager({
      state: db.getSnapshot(),
      userId,
      orgId,
      nextStatus,
      managerName: managerName || 'مدیر تشکل',
    });
    if (!ok) return sendError(res, 404, 'NOT_FOUND', 'عضویت تشکلی یافت نشد.');
    return saveAndRespond(res);
  });

  router.post('/approvals/mission', (req, res) => {
    const { userMissionId, approve, actor } = req.body as {
      userMissionId: string;
      approve: boolean;
      actor?: string;
    };
    const ok = approvePendingMissionByAdmin({
      state: db.getSnapshot(),
      userMissionId,
      approve: Boolean(approve),
      actor: actor || 'مدیر سامانه',
    });
    if (!ok) return sendError(res, 404, 'NOT_FOUND', 'مأموریت در انتظار تأیید یافت نشد.');
    return saveAndRespond(res);
  });

  router.post('/simulate', (req, res) => {
    const { userId, eventType, trustTier, payload, mode, idempotencyKey } = req.body as {
      userId: string;
      eventType: string;
      trustTier?: TrustTier;
      payload?: Record<string, unknown>;
      mode?: 'dry_run' | 'commit';
      idempotencyKey?: string;
    };
    const simMode = mode === 'commit' ? 'commit' : 'dry_run';
    const simulation = simulateAdminScenario({
      state: db.getSnapshot(),
      userId,
      eventType,
      trustTier,
      payload,
      mode: simMode,
      idempotencyKey,
    });
    if (simMode === 'commit') {
      return saveAndRespond(res, { simulation });
    }
    return res.json({ ok: true, simulation, snapshot: db.getSnapshot() });
  });

  // --------------------------------------------------------------------------
  // Generic Skill Roadmaps Lab & Multi-Role Collaborative Missions
  // --------------------------------------------------------------------------
  router.post('/skill-roadmaps', (req, res) => {
    const item = req.body.item as SkillRoadmap;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.skillTitle) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات مسیر مهارتی ناقص است.');
    }
    const weightCheck = validateSkillRoadmapWeights(item);
    if (!weightCheck.valid) {
      return sendError(res, 400, 'VALIDATION_ERROR', weightCheck.error || 'درخواست نامعتبر است.');
    }
    upsertById(
      db.getSnapshot().skillRoadmaps,
      item,
      'skill_roadmap',
      actor,
      `مسیر مهارتی «${item.skillTitle}»`
    );
    return saveAndRespond(res);
  });

  router.delete('/skill-roadmaps/:id', (req, res) => {
    const snap = db.getSnapshot();
    snap.skillRoadmaps = snap.skillRoadmaps.filter((r) => r.id !== req.params.id);
    return saveAndRespond(res);
  });

  router.post('/skill-roadmaps/submit', (req, res) => {
    const { userId, roadmapId, missionId, submissionNote, attachments, idempotencyKey } = req.body as {
      userId: string;
      roadmapId: string;
      missionId: string;
      submissionNote: string;
      attachments?: Array<Omit<SkillMissionAttachment, 'id' | 'createdAt'>>;
      idempotencyKey?: string;
    };
    const result = submitSkillRoadmapMission({
      state: db.getSnapshot(),
      userId,
      roadmapId,
      missionId,
      submissionNote: submissionNote || '',
      attachments,
      idempotencyKey,
    });
    if (!result.ok) return sendError(res, 400, 'VALIDATION_ERROR', result.error || 'درخواست نامعتبر است.');
    return saveAndRespond(res, { result });
  });

  router.post('/skill-roadmaps/review', (req, res) => {
    const {
      userId,
      roadmapId,
      missionId,
      decision,
      evaluatorName,
      evaluatorNote,
      skillVerificationDecision,
      evaluatedSkillLevel,
      idempotencyKey,
    } = req.body as {
      userId: string;
      roadmapId: string;
      missionId: string;
      decision: 'approved' | 'needs_revision' | 'rejected';
      evaluatorName?: string;
      evaluatorNote?: string;
      skillVerificationDecision?: 'none' | 'evaluated_only' | 'verified' | 'not_verified';
      evaluatedSkillLevel?: 0 | SkillProficiencyLevel;
      idempotencyKey?: string;
    };
    const result = reviewSkillRoadmapMission({
      state: db.getSnapshot(),
      userId,
      roadmapId,
      missionId,
      decision,
      evaluatorName: evaluatorName || 'ارزیاب تخصصی اشراق',
      evaluatorNote: evaluatorNote || '',
      skillVerificationDecision,
      evaluatedSkillLevel,
      idempotencyKey,
    });
    if (!result.ok) return sendError(res, 400, 'VALIDATION_ERROR', result.error || 'درخواست نامعتبر است.');
    return saveAndRespond(res, { result });
  });

  router.post('/skill-roadmaps/simulate', (req, res) => {
    const { mode, action, userId, roadmapId, missionId, note, evaluatorName, evaluatedSkillLevel } =
      req.body as {
        mode?: 'dry_run' | 'commit';
        action: 'submit' | 'approve' | 'approve_and_verify' | 'reject' | 'needs_revision';
        userId: string;
        roadmapId: string;
        missionId: string;
        note?: string;
        evaluatorName?: string;
        evaluatedSkillLevel?: SkillProficiencyLevel;
      };
    const simMode = mode === 'commit' ? 'commit' : 'dry_run';
    const simulation = simulateSkillRoadmapAction({
      state: db.getSnapshot(),
      mode: simMode,
      action,
      userId,
      roadmapId,
      missionId,
      note,
      evaluatorName,
      evaluatedSkillLevel,
    });
    if (simMode === 'commit') {
      return saveAndRespond(res, { simulation });
    }
    return res.json({ ok: true, simulation, snapshot: db.getSnapshot() });
  });

  router.post('/multi-role-collabs', (req, res) => {
    const item = req.body.item as MultiRoleCollaborationMission;
    const actor = String(req.body.actor || 'مدیر سامانه');
    if (!item?.id || !item?.title) return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات پروژه همکاری ناقص است.');
    upsertById(
      db.getSnapshot().multiRoleCollaborations,
      item,
      'multi_role_collaboration',
      actor,
      `پروژه مشترک «${item.title}»`
    );
    return saveAndRespond(res);
  });

  router.post('/multi-role-collabs/advance', (req, res) => {
    const { collabId, userId, nextStage, deliverableNote, evaluatorNote, actor } = req.body as {
      collabId: string;
      userId: string;
      nextStage: MultiRoleCollabStage;
      deliverableNote?: string;
      evaluatorNote?: string;
      actor?: string;
    };
    const result = advanceMultiRoleCollabParticipant({
      state: db.getSnapshot(),
      collabId,
      userId,
      nextStage,
      deliverableNote,
      evaluatorNote,
      actor: actor || 'مدیر پروژه',
    });
    if (!result.ok) return sendError(res, 400, 'VALIDATION_ERROR', result.error || 'درخواست نامعتبر است.');
    return saveAndRespond(res, { result });
  });

  router.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    sendInternalError(res, err, 'خطای داخلی در موتور گیمیفیکیشن.', 'GAMIFICATION');
  });

  return router;
}
