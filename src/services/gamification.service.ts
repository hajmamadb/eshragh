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
} from '../gamification/engine';
import {
  createInitialGamificationSeed,
  ensureOnboardingMilestonesInSnapshot,
} from '../gamification/seed';
import {
  advanceMultiRoleCollabParticipant,
  reviewSkillRoadmapMission,
  simulateSkillRoadmapAction,
  submitSkillRoadmapMission,
  validateSkillRoadmapWeights,
} from '../gamification/skill-roadmap-engine';
import {
  AdminSimulationResult,
  AudienceSegment,
  BadgeChain,
  BadgeEligibilityExplanation,
  EventDefinition,
  GamificationAnalyticsSummary,
  GamificationBadge,
  GamificationCampaign,
  GamificationDatabaseSnapshot,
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
  RuleDryRunReport,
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
} from '../gamification/types';
import {
  getAccountScopeKey,
  readScopedStorage,
  readStorage,
  STORAGE_KEYS,
  writeStorage,
} from '../lib/storage';
import { ActivityRecord } from '../types/activity';
import { AdminReviewStore } from '../types/admin';
import { UserProfile } from '../types/user';

// ============================================================================
// Client-Server Synchronized Gamification Service
// Authoritative SQLite REST API (/api/gamification/*) with reactive subscriber
// cache and transparent offline fallback so UI stays snappy and consistent.
// ============================================================================

type Listener = (snapshot: GamificationDatabaseSnapshot) => void;
const listeners = new Set<Listener>();
let memorySnapshot: GamificationDatabaseSnapshot | null = null;
let initialFetchPromise: Promise<GamificationDatabaseSnapshot> | null = null;

function notifyListeners(snap: GamificationDatabaseSnapshot) {
  memorySnapshot = snap;
  writeStorage(STORAGE_KEYS.GAMIFICATION_CACHE, snap);
  for (const listener of listeners) {
    try {
      listener(snap);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function getCachedGamificationSnapshot(): GamificationDatabaseSnapshot {
  if (memorySnapshot) return memorySnapshot;
  const cached = readStorage<GamificationDatabaseSnapshot | null>(
    STORAGE_KEYS.GAMIFICATION_CACHE,
    null
  );
  if (
    cached &&
    cached.schemaVersion === 3 &&
    Array.isArray(cached.rules) &&
    Array.isArray(cached.progressionPaths) &&
    Array.isArray(cached.servicePaths) &&
    Array.isArray(cached.skillRoadmaps)
  ) {
    ensureOnboardingMilestonesInSnapshot(cached);
    memorySnapshot = cached;
    return cached;
  }
  const seed = createInitialGamificationSeed();
  memorySnapshot = seed;
  writeStorage(STORAGE_KEYS.GAMIFICATION_CACHE, seed);
  return seed;
}

export function subscribeGamification(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function fetchGamificationState(force = false): Promise<GamificationDatabaseSnapshot> {
  if (!force && initialFetchPromise) return initialFetchPromise;
  const run = async (): Promise<GamificationDatabaseSnapshot> => {
    try {
      const res = await fetch('/api/gamification/state');
      if (res.ok) {
        const data = (await res.json()) as { ok: boolean; snapshot: GamificationDatabaseSnapshot };
        if (data?.ok && data.snapshot) {
          notifyListeners(data.snapshot);
          return data.snapshot;
        }
      }
    } catch {
      // fallback to cached snapshot when running without Express backend
    }
    return getCachedGamificationSnapshot();
  };
  initialFetchPromise = run();
  return initialFetchPromise;
}

async function apiMutate<T = Record<string, unknown>>(
  endpoint: string,
  method: 'POST' | 'DELETE',
  body: Record<string, unknown> | undefined,
  localFallback: (snap: GamificationDatabaseSnapshot) => T
): Promise<{ snapshot: GamificationDatabaseSnapshot; extra?: T }> {
  try {
    const res = await fetch(`/api/gamification${endpoint}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) {
      const data = (await res.json()) as { ok: boolean; snapshot: GamificationDatabaseSnapshot } & T;
      if (data?.ok && data.snapshot) {
        notifyListeners(data.snapshot);
        return { snapshot: data.snapshot, extra: data };
      }
    }
  } catch {
    // offline/fallback execution using identical isomorphic core engine
  }

  const snap = JSON.parse(
    JSON.stringify(getCachedGamificationSnapshot())
  ) as GamificationDatabaseSnapshot;
  const extra = localFallback(snap);
  notifyListeners(snap);
  return { snapshot: snap, extra };
}

// ----------------------------------------------------------------------------
// CRUD Operations (Zero-Code Admin Panel Actions)
// ----------------------------------------------------------------------------
export async function savePointType(item: PointType, actor = 'مدیر سامانه') {
  return apiMutate('/point-types', 'POST', { item, actor }, (snap) => {
    const idx = snap.pointTypes.findIndex((p) => p.id === item.id);
    if (idx >= 0) snap.pointTypes[idx] = item;
    else snap.pointTypes.unshift(item);
    return {};
  });
}

export async function deletePointType(id: string) {
  return apiMutate(`/point-types/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.pointTypes = snap.pointTypes.filter((p) => p.id !== id);
    return {};
  });
}

export async function saveBadge(item: GamificationBadge, actor = 'مدیر سامانه') {
  return apiMutate('/badges', 'POST', { item, actor }, (snap) => {
    const idx = snap.badges.findIndex((b) => b.id === item.id);
    if (idx >= 0) snap.badges[idx] = item;
    else snap.badges.unshift(item);
    syncAllUsersProgress(snap);
    return {};
  });
}

export async function deleteBadge(id: string) {
  return apiMutate(`/badges/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.badges = snap.badges.filter((b) => b.id !== id);
    return {};
  });
}

export async function saveBadgeChain(item: BadgeChain, actor = 'مدیر سامانه') {
  return apiMutate('/badge-chains', 'POST', { item, actor }, (snap) => {
    const idx = snap.badgeChains.findIndex((c) => c.id === item.id);
    if (idx >= 0) snap.badgeChains[idx] = item;
    else snap.badgeChains.unshift(item);
    return {};
  });
}

export async function saveLevel(item: GamificationLevel, actor = 'مدیر سامانه') {
  return apiMutate('/levels', 'POST', { item, actor }, (snap) => {
    const idx = snap.levels.findIndex((l) => l.id === item.id);
    if (idx >= 0) snap.levels[idx] = item;
    else snap.levels.unshift(item);
    snap.levels.sort((a, b) => a.rank - b.rank);
    for (const u of snap.userProfiles) recalculateUserLevel(u, snap);
    return {};
  });
}

export async function deleteLevel(id: string) {
  return apiMutate(`/levels/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.levels = snap.levels.filter((l) => l.id !== id);
    for (const u of snap.userProfiles) recalculateUserLevel(u, snap);
    return {};
  });
}

export async function saveMission(item: GamificationMission, actor = 'مدیر سامانه') {
  return apiMutate('/missions', 'POST', { item, actor }, (snap) => {
    const idx = snap.missions.findIndex((m) => m.id === item.id);
    if (idx >= 0) snap.missions[idx] = item;
    else snap.missions.unshift(item);
    syncAllUsersProgress(snap);
    return {};
  });
}

export async function deleteMission(id: string) {
  return apiMutate(`/missions/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.missions = snap.missions.filter((m) => m.id !== id);
    return {};
  });
}

export async function saveRule(
  item: GamificationRule,
  changeNote = 'ویرایش و انتشار نسخه جدید',
  actor = 'مدیر سامانه'
) {
  return apiMutate('/rules', 'POST', { item, changeNote, actor }, (snap) => {
    const idx = snap.rules.findIndex((r) => r.id === item.id);
    const nextVersion = idx >= 0 ? (snap.rules[idx].version || 1) + 1 : 1;
    const now = new Date().toISOString();
    const versioned: GamificationRule = { ...item, version: nextVersion, updatedAt: now };
    if (idx >= 0) snap.rules[idx] = versioned;
    else snap.rules.unshift(versioned);
    snap.ruleVersions.unshift({
      id: `rv-${versioned.id}-v${nextVersion}-${Date.now()}`,
      ruleId: versioned.id,
      version: nextVersion,
      snapshot: JSON.parse(JSON.stringify(versioned)) as GamificationRule,
      changeNote,
      publishedBy: actor,
      publishedAt: now,
    });
    appendAuditLog(snap, {
      actor,
      action: 'rule_published',
      entityType: 'rule',
      entityId: versioned.id,
      summary: `ثبت نسخه ${nextVersion} قانون «${versioned.title}»`,
    });
    return { rule: versioned };
  });
}

export async function deleteRule(id: string) {
  return apiMutate(`/rules/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.rules = snap.rules.filter((r) => r.id !== id);
    return {};
  });
}

export async function runRuleDryRun(
  rule: GamificationRule,
  sampleEventType?: string
): Promise<RuleDryRunReport> {
  try {
    const res = await fetch('/api/gamification/rules/dry-run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rule, sampleEventType }),
    });
    if (res.ok) {
      const data = (await res.json()) as { ok: boolean; report: RuleDryRunReport };
      if (data?.ok && data.report) return data.report;
    }
  } catch {
    // local deterministic dry-run
  }
  return dryRunRule(rule, getCachedGamificationSnapshot(), sampleEventType);
}

export async function saveRewardDefinition(item: GamificationRewardDefinition, actor = 'مدیر سامانه') {
  return apiMutate('/rewards', 'POST', { item, actor }, (snap) => {
    const idx = snap.rewards.findIndex((r) => r.id === item.id);
    if (idx >= 0) snap.rewards[idx] = item;
    else snap.rewards.unshift(item);
    return {};
  });
}

export async function deleteRewardDefinition(id: string) {
  return apiMutate(`/rewards/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.rewards = snap.rewards.filter((r) => r.id !== id);
    return {};
  });
}

export async function saveEventDefinition(item: EventDefinition, actor = 'مدیر سامانه') {
  return apiMutate('/event-definitions', 'POST', { item, actor }, (snap) => {
    const idx = snap.eventDefinitions.findIndex((e) => e.id === item.id);
    if (idx >= 0) snap.eventDefinitions[idx] = item;
    else snap.eventDefinitions.unshift(item);
    return {};
  });
}

export async function saveAudience(item: AudienceSegment, actor = 'مدیر سامانه') {
  return apiMutate('/audiences', 'POST', { item, actor }, (snap) => {
    const idx = snap.audiences.findIndex((a) => a.id === item.id);
    if (idx >= 0) snap.audiences[idx] = item;
    else snap.audiences.unshift(item);
    return {};
  });
}

export async function deleteAudience(id: string) {
  return apiMutate(`/audiences/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.audiences = snap.audiences.filter((a) => a.id !== id);
    return {};
  });
}

export async function saveCampaign(item: GamificationCampaign, actor = 'مدیر سامانه') {
  return apiMutate('/campaigns', 'POST', { item, actor }, (snap) => {
    const idx = snap.campaigns.findIndex((c) => c.id === item.id);
    if (idx >= 0) snap.campaigns[idx] = item;
    else snap.campaigns.unshift(item);
    return {};
  });
}

export async function deleteCampaign(id: string) {
  return apiMutate(`/campaigns/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.campaigns = snap.campaigns.filter((c) => c.id !== id);
    return {};
  });
}

// ----------------------------------------------------------------------------
// Events, Domain Actions & Admin Integrity Controls
// ----------------------------------------------------------------------------
export async function emitGamificationEvent(params: {
  userId: string;
  eventType: string;
  trustTier?: TrustTier;
  payload?: Record<string, unknown>;
  idempotencyKey?: string;
}) {
  return apiMutate('/events/emit', 'POST', params as Record<string, unknown>, (snap) => {
    const result = processGamificationEvent({ state: snap, ...params });
    return { result };
  });
}

export async function upsertUserSkill(
  userId: string,
  skill: UserSkillRecord,
  eventType?: string,
  trustTier?: TrustTier
) {
  return apiMutate(
    `/users/${encodeURIComponent(userId)}/skills`,
    'POST',
    { skill, eventType, trustTier },
    (snap) => {
      const profile = snap.userProfiles.find((u) => u.userId === userId);
      if (!profile) return {};
      const idx = profile.skills.findIndex((s) => s.skillId === skill.skillId || s.id === skill.id);
      if (idx >= 0) profile.skills[idx] = skill;
      else profile.skills.unshift(skill);
      if (skill.roleId && !profile.primaryRoleIds.includes(skill.roleId)) {
        profile.primaryRoleIds.push(skill.roleId);
      }
      const result = processGamificationEvent({
        state: snap,
        userId,
        eventType: eventType || (skill.verificationStatus === 'verified' ? 'SkillVerified' : 'SkillAdded'),
        trustTier:
          trustTier ||
          (skill.verificationStatus === 'verified'
            ? 'verified'
            : skill.verificationStatus === 'documented'
            ? 'documented'
            : 'self_declared'),
        payload: { skillId: skill.skillId, skillTitle: skill.skillTitle },
        idempotencyKey: `${eventType || 'SkillUpdate'}::${userId}::${skill.skillId}::${skill.verificationStatus}::${skill.verifiedLevel}::${skill.evidenceItems.length}`,
      });
      return { result };
    }
  );
}

export async function upsertUserOrganization(
  userId: string,
  org: UserOrganizationMembership,
  activityIdentityMode?: UserGamificationProfile['activityIdentityMode']
) {
  return apiMutate(
    `/users/${encodeURIComponent(userId)}/organizations`,
    'POST',
    { org, activityIdentityMode },
    (snap) => {
      const profile = snap.userProfiles.find((u) => u.userId === userId);
      if (!profile) return {};
      if (activityIdentityMode) profile.activityIdentityMode = activityIdentityMode;
      profile.activityProfileCompleted = true;
      const idx = profile.organizations.findIndex((o) => o.id === org.id);
      if (idx >= 0) profile.organizations[idx] = org;
      else profile.organizations.unshift(org);
      const isVerified = org.verificationStatus === 'verified';
      const result = processGamificationEvent({
        state: snap,
        userId,
        eventType: isVerified ? 'OrganizationVerified' : 'GroupJoined',
        trustTier: isVerified ? 'verified' : 'self_declared',
        payload: { orgId: org.id, orgName: org.name },
        idempotencyKey: `org::${userId}::${org.id}::${org.verificationStatus}`,
      });
      return { result };
    }
  );
}

export async function upsertUserConnection(userId: string, connection: UserConnectionRecord) {
  return apiMutate(
    `/users/${encodeURIComponent(userId)}/connections`,
    'POST',
    { connection },
    (snap) => {
      const profile = snap.userProfiles.find((u) => u.userId === userId);
      if (!profile) return {};
      const idx = profile.connections.findIndex(
        (c) => c.id === connection.id || c.peerUserId === connection.peerUserId
      );
      if (idx >= 0) profile.connections[idx] = connection;
      else profile.connections.unshift(connection);
      const result = processGamificationEvent({
        state: snap,
        userId,
        eventType: 'ConnectionCreated',
        trustTier: connection.status === 'accepted' ? 'real_verified_outcome' : 'self_declared',
        payload: { peerUserId: connection.peerUserId, status: connection.status },
        idempotencyKey: `conn::${userId}::${connection.peerUserId}::${connection.status}`,
      });
      return { result };
    }
  );
}

export async function upsertUserCollaboration(userId: string, collaboration: UserCollaborationRecord) {
  return apiMutate(
    `/users/${encodeURIComponent(userId)}/collaborations`,
    'POST',
    { collaboration },
    (snap) => {
      const profile = snap.userProfiles.find((u) => u.userId === userId);
      if (!profile) return {};
      const idx = profile.collaborations.findIndex((c) => c.id === collaboration.id);
      if (idx >= 0) profile.collaborations[idx] = collaboration;
      else profile.collaborations.unshift(collaboration);
      const isMutuallyVerified =
        collaboration.status === 'mutually_verified' &&
        collaboration.initiatorConfirmed &&
        collaboration.counterpartyConfirmed &&
        Boolean(collaboration.outcomeSummary?.trim());
      const result = processGamificationEvent({
        state: snap,
        userId,
        eventType: isMutuallyVerified
          ? 'CollaborationVerified'
          : collaboration.type === 'service_offered'
          ? 'ServiceOffered'
          : 'CollaborationStarted',
        trustTier: isMutuallyVerified ? 'real_verified_outcome' : 'documented',
        payload: {
          collaborationId: collaboration.id,
          counterpartyUserId: collaboration.counterpartyUserId,
          counterpartyConfirmed: collaboration.counterpartyConfirmed,
        },
        idempotencyKey: `collab::${userId}::${collaboration.id}::${collaboration.status}::${collaboration.counterpartyConfirmed}`,
      });
      return { result };
    }
  );
}

export async function manualAdjustPoints(params: {
  userId: string;
  pointTypeId: string;
  amount: number;
  reason: string;
  actor?: string;
}) {
  return apiMutate('/points/manual-adjust', 'POST', params as Record<string, unknown>, (snap) => {
    adjustPointsManually({ state: snap, ...params, actor: params.actor || 'مدیر سامانه' });
    return {};
  });
}

export async function reverseLedgerEntry(ledgerEntryId: string, reason: string, actor = 'مدیر سامانه') {
  return apiMutate('/points/reverse', 'POST', { ledgerEntryId, reason, actor }, (snap) => {
    reversePointLedgerEntry({ state: snap, ledgerEntryId, reason, actor });
    return {};
  });
}

export async function changeUserBadgeStatus(
  grantId: string,
  nextStatus: RewardGrantStatus,
  reason: string,
  actor = 'مدیر سامانه'
) {
  return apiMutate(
    `/user-badges/${encodeURIComponent(grantId)}/status`,
    'POST',
    { nextStatus, reason, actor },
    (snap) => {
      updateBadgeGrantStatus({ state: snap, grantId, nextStatus, reason, actor });
      return {};
    }
  );
}

export async function resolveFraudAlert(alertId: string) {
  return apiMutate(`/fraud-alerts/${encodeURIComponent(alertId)}/resolve`, 'POST', {}, (snap) => {
    const a = snap.fraudAlerts.find((f) => f.id === alertId);
    if (a) a.resolved = true;
    return {};
  });
}

export async function resetGamificationToSeed() {
  return apiMutate('/reset-seed', 'POST', {}, () => createInitialGamificationSeed());
}

// ----------------------------------------------------------------------------
// Progression Paths, Service Paths, Feedback, Approvals & Simulation
// ----------------------------------------------------------------------------
export async function saveProgressionPath(item: ProgressionPath, actor = 'مدیر سامانه') {
  return apiMutate('/progression-paths', 'POST', { item, actor }, (snap) => {
    const idx = snap.progressionPaths.findIndex((p) => p.id === item.id);
    if (idx >= 0) snap.progressionPaths[idx] = item;
    else snap.progressionPaths.unshift(item);
    syncAllUsersProgress(snap);
    return {};
  });
}

export async function deleteProgressionPath(id: string) {
  return apiMutate(`/progression-paths/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.progressionPaths = snap.progressionPaths.filter((p) => p.id !== id);
    return {};
  });
}

export async function saveServicePath(item: ServicePath, actor = 'مدیر سامانه') {
  return apiMutate('/service-paths', 'POST', { item, actor }, (snap) => {
    const idx = snap.servicePaths.findIndex((s) => s.id === item.id);
    if (idx >= 0) snap.servicePaths[idx] = item;
    else snap.servicePaths.unshift(item);
    syncAllUsersProgress(snap);
    return {};
  });
}

export async function deleteServicePath(id: string) {
  return apiMutate(`/service-paths/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.servicePaths = snap.servicePaths.filter((s) => s.id !== id);
    return {};
  });
}

export async function requestOfficialService(params: {
  userId: string;
  servicePathId: string;
  documents: Array<{ title: string; urlOrNote: string }>;
}) {
  return apiMutate('/service-paths/request', 'POST', params as Record<string, unknown>, (snap) => {
    const res = submitServicePathOfficialRequest({ state: snap, ...params });
    return { record: res.record, error: res.error };
  });
}

export async function decideOfficialServiceStatus(params: {
  recordId: string;
  nextState: Extract<
    ServicePathLifecycleState,
    'official_review_in_progress' | 'approved' | 'rejected' | 'service_activated'
  >;
  reviewNote: string;
  actor?: string;
}) {
  return apiMutate('/service-paths/decide', 'POST', params as Record<string, unknown>, (snap) => {
    const record = decideServicePathOfficialStatus({
      state: snap,
      ...params,
      actor: params.actor || 'مرجع تأیید رسمی',
    });
    return { record };
  });
}

export async function submitUserFeedback(params: {
  fromUserId: string;
  toUserId: string;
  text: string;
  category: UserFeedbackRecord['category'];
  autoConfirmRecipient?: boolean;
}) {
  return apiMutate('/feedback/submit', 'POST', params as Record<string, unknown>, (snap) => {
    const result = submitFeedbackWithValidation({ state: snap, ...params });
    return { result };
  });
}

export async function confirmUserFeedback(feedbackId: string, recipientUserId: string) {
  return apiMutate('/feedback/confirm', 'POST', { feedbackId, recipientUserId }, (snap) => {
    const result = confirmFeedbackByRecipient({ state: snap, feedbackId, recipientUserId });
    return { result };
  });
}

export async function approveOrVerifySkill(params: {
  userId: string;
  skillRecordId: string;
  nextStatus: 'evaluated' | 'verified' | 'rejected';
  verifiedLevel: 0 | SkillProficiencyLevel;
  method: SkillVerificationMethod;
  evaluatorName: string;
}) {
  return apiMutate('/approvals/skill', 'POST', params as Record<string, unknown>, (snap) => {
    const result = evaluateOrVerifySingleSkill({ state: snap, ...params });
    return { result };
  });
}

export async function approveOrgMembership(params: {
  userId: string;
  orgId: string;
  nextStatus: OrgMembershipVerificationStatus;
  managerName: string;
}) {
  return apiMutate('/approvals/organization', 'POST', params as Record<string, unknown>, (snap) => {
    confirmOrgMembershipByManager({ state: snap, ...params });
    return {};
  });
}

export async function approvePendingMission(userMissionId: string, approve: boolean, actor = 'مدیر سامانه') {
  return apiMutate('/approvals/mission', 'POST', { userMissionId, approve, actor }, (snap) => {
    approvePendingMissionByAdmin({ state: snap, userMissionId, approve, actor });
    return {};
  });
}

export async function runAdminSimulation(params: {
  userId: string;
  eventType: string;
  trustTier?: TrustTier;
  payload?: Record<string, unknown>;
  mode: 'dry_run' | 'commit';
  idempotencyKey?: string;
}): Promise<{ simulation: AdminSimulationResult; snapshot: GamificationDatabaseSnapshot }> {
  try {
    const res = await fetch('/api/gamification/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok: boolean;
        simulation: AdminSimulationResult;
        snapshot: GamificationDatabaseSnapshot;
      };
      if (data?.ok && data.simulation) {
        if (params.mode === 'commit' && data.snapshot) {
          notifyListeners(data.snapshot);
        }
        return { simulation: data.simulation, snapshot: data.snapshot || getCachedGamificationSnapshot() };
      }
    }
  } catch {
    // offline fallback
  }

  const snap =
    params.mode === 'commit'
      ? (JSON.parse(JSON.stringify(getCachedGamificationSnapshot())) as GamificationDatabaseSnapshot)
      : getCachedGamificationSnapshot();
  const simulation = simulateAdminScenario({ state: snap, ...params });
  if (params.mode === 'commit') notifyListeners(snap);
  return { simulation, snapshot: snap };
}

// ----------------------------------------------------------------------------
// Skill Roadmaps Lab & Multi-Role Collaborative Missions Client Methods
// ----------------------------------------------------------------------------
export async function saveSkillRoadmap(item: SkillRoadmap, actor = 'مدیر سامانه') {
  const check = validateSkillRoadmapWeights(item);
  if (!check.valid) {
    return { ok: false as const, error: check.error, snapshot: getCachedGamificationSnapshot() };
  }
  const res = await apiMutate('/skill-roadmaps', 'POST', { item, actor }, (snap) => {
    if (!Array.isArray(snap.skillRoadmaps)) snap.skillRoadmaps = [];
    const idx = snap.skillRoadmaps.findIndex((r) => r.id === item.id);
    if (idx >= 0) snap.skillRoadmaps[idx] = item;
    else snap.skillRoadmaps.unshift(item);
    return {};
  });
  return { ok: true as const, snapshot: res.snapshot };
}

export async function deleteSkillRoadmap(id: string) {
  return apiMutate(`/skill-roadmaps/${encodeURIComponent(id)}`, 'DELETE', undefined, (snap) => {
    snap.skillRoadmaps = (snap.skillRoadmaps || []).filter((r) => r.id !== id);
    return {};
  });
}

export async function submitSkillRoadmapMissionClient(params: {
  userId: string;
  roadmapId: string;
  missionId: string;
  submissionNote: string;
  attachments?: Array<Omit<SkillMissionAttachment, 'id' | 'createdAt'>>;
  idempotencyKey?: string;
}) {
  return apiMutate('/skill-roadmaps/submit', 'POST', params as Record<string, unknown>, (snap) => {
    const result = submitSkillRoadmapMission({ state: snap, ...params });
    return { result };
  });
}

export async function reviewSkillRoadmapMissionClient(params: {
  userId: string;
  roadmapId: string;
  missionId: string;
  decision: 'approved' | 'needs_revision' | 'rejected';
  evaluatorName: string;
  evaluatorNote: string;
  skillVerificationDecision?: 'none' | 'evaluated_only' | 'verified' | 'not_verified';
  evaluatedSkillLevel?: 0 | SkillProficiencyLevel;
}) {
  return apiMutate('/skill-roadmaps/review', 'POST', params as Record<string, unknown>, (snap) => {
    const result = reviewSkillRoadmapMission({ state: snap, ...params });
    return { result };
  });
}

export async function simulateSkillRoadmapClient(params: {
  mode: 'dry_run' | 'commit';
  action: 'submit' | 'approve' | 'approve_and_verify' | 'reject' | 'needs_revision';
  userId: string;
  roadmapId: string;
  missionId: string;
  note?: string;
  evaluatorName?: string;
  evaluatedSkillLevel?: SkillProficiencyLevel;
}) {
  try {
    const res = await fetch('/api/gamification/skill-roadmaps/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        ok: boolean;
        simulation: ReturnType<typeof simulateSkillRoadmapAction>;
        snapshot?: GamificationDatabaseSnapshot;
      };
      if (data?.ok && data.simulation) {
        if (params.mode === 'commit' && data.snapshot) notifyListeners(data.snapshot);
        return data.simulation;
      }
    }
  } catch {
    // offline fallback
  }
  const snap =
    params.mode === 'commit'
      ? (JSON.parse(JSON.stringify(getCachedGamificationSnapshot())) as GamificationDatabaseSnapshot)
      : getCachedGamificationSnapshot();
  const sim = simulateSkillRoadmapAction({ state: snap, ...params });
  if (params.mode === 'commit') notifyListeners(snap);
  return sim;
}

export async function saveMultiRoleCollab(
  item: MultiRoleCollaborationMission,
  actor = 'مدیر سامانه'
) {
  return apiMutate('/multi-role-collabs', 'POST', { item, actor }, (snap) => {
    if (!Array.isArray(snap.multiRoleCollaborations)) snap.multiRoleCollaborations = [];
    const idx = snap.multiRoleCollaborations.findIndex((c) => c.id === item.id);
    if (idx >= 0) snap.multiRoleCollaborations[idx] = item;
    else snap.multiRoleCollaborations.unshift(item);
    return {};
  });
}

export async function advanceMultiRoleCollabClient(params: {
  collabId: string;
  userId: string;
  nextStage: MultiRoleCollabStage;
  deliverableNote?: string;
  evaluatorNote?: string;
  actor?: string;
}) {
  return apiMutate(
    '/multi-role-collabs/advance',
    'POST',
    params as Record<string, unknown>,
    (snap) => {
      const result = advanceMultiRoleCollabParticipant({
        state: snap,
        ...params,
        actor: params.actor || 'مدیر پروژه',
      });
      return { result };
    }
  );
}

export function getBadgeExplanation(
  userId: string,
  badgeId: string,
  snapshot?: GamificationDatabaseSnapshot
): BadgeEligibilityExplanation | null {
  return explainBadgeEligibility(userId, badgeId, snapshot || getCachedGamificationSnapshot());
}

export function getAnalyticsSummary(
  snapshot?: GamificationDatabaseSnapshot
): GamificationAnalyticsSummary {
  return computeGamificationAnalytics(snapshot || getCachedGamificationSnapshot());
}

// ----------------------------------------------------------------------------
// Bridge: Sync Live Platform User + Activity + Admin Reviews -> Gamification
// ----------------------------------------------------------------------------
export function getGamificationUserId(user: UserProfile | null): string {
  if (!user) return 'usr-test-a';
  return `live_${getAccountScopeKey(user)}`;
}

export async function syncLiveUserToGamification(
  user: UserProfile | null,
  activity: ActivityRecord,
  adminReviews?: AdminReviewStore
): Promise<GamificationDatabaseSnapshot> {
  if (!user) return getCachedGamificationSnapshot();

  const userId = getGamificationUserId(user);
  const scopeKey = getAccountScopeKey(user);
  const existingSnap = getCachedGamificationSnapshot();
  const prev = existingSnap.userProfiles.find((u) => u.userId === userId);

  const activeCards = activity.profileCards.filter((c) => !c.archivedAt);
  const allEnvs = activeCards.flatMap((c) => c.environments || []);
  const verifiedEnvs = allEnvs.filter((e) => e.verificationStatus === 'verified');
  const verifiedPlatforms = Array.from(new Set(verifiedEnvs.map((e) => e.platform)));

  // Check admin override on identity if present
  const reviews = adminReviews || readStorage<AdminReviewStore>(STORAGE_KEYS.ADMIN_REVIEWS, {});
  const identityOverride = reviews['live-identity-' + user.id];
  const personalVerified = identityOverride
    ? identityOverride.status === 'verified'
    : user.shahkarVerified === true;

  const educationLevel =
    user.seminaryStatus === 'seminary'
      ? user.seminaryLevel || user.seminaryDegreeStatus || 'حوزوی'
      : user.nonSeminaryEducation || user.alternativeCertificate || '';

  // Map skills from published activity cards while keeping user's declared/verified skills from skill tree
  const existingSkillsByTitle = new Map((prev?.skills || []).map((s) => [s.skillTitle, s]));
  const mergedSkills: UserSkillRecord[] = [...(prev?.skills || [])];

  for (const card of activeCards) {
    for (const skName of card.detectedSkills || []) {
      if (!skName || existingSkillsByTitle.has(skName)) continue;
      const verdict = (card.roleSkillVerdicts || []).find(
        (v) => v.itemType === 'skill' && v.name === skName
      );
      const isVerified = verdict?.status === 'confirmed_ai';
      const isDocumented = Boolean(verdict?.documentSubmitted);
      const rec: UserSkillRecord = {
        id: `sk-live-${skName.slice(0, 12)}-${mergedSkills.length + 1}`,
        roleId: 'role-01',
        roleTitle: card.detectedRole || 'نقش تخصصی',
        domainId: 'domain-auto',
        domainTitle: card.detectedSpecialty || 'حوزه تخصصی',
        specialtyId: 'spec-auto',
        specialtyTitle: card.detectedTendency || card.detectedSpecialty || 'تخصص',
        skillId: `auto_${skName}`,
        skillTitle: skName,
        declaredLevel: 3,
        verifiedLevel: isVerified ? 3 : 0,
        verificationStatus: isVerified
          ? 'verified'
          : isDocumented
          ? 'documented'
          : 'self_declared',
        verificationMethod: isVerified ? 'ai_evidence' : undefined,
        evidenceItems: verdict?.documentSubmitted
          ? [
              {
                id: `ev-${verdict.id}`,
                title: verdict.submittedDocumentName || 'مستند مهارت',
                type: 'portfolio',
                urlOrNote: verdict.submittedDocumentUrl || verdict.submittedDocumentNote || '',
                submittedAt: verdict.submittedAt || card.updatedAt,
                reviewStatus: isVerified ? 'approved' : 'pending',
              },
            ]
          : [],
        updatedAt: card.updatedAt || new Date().toISOString(),
        verifiedAt: isVerified ? card.updatedAt : undefined,
      };
      mergedSkills.push(rec);
      existingSkillsByTitle.set(skName, rec);
    }
  }

  // Pull social groups from MyPage storage if present
  const socialProfile = readScopedStorage<{ username?: string; groups?: string[] }>(
    STORAGE_KEYS.SOCIAL_PROFILE,
    {},
    scopeKey
  );
  const existingOrgs = [...(prev?.organizations || [])];
  for (const gName of socialProfile.groups || []) {
    if (!existingOrgs.some((o) => o.name === gName)) {
      existingOrgs.push({
        id: `org-live-${existingOrgs.length + 1}`,
        name: gName,
        type: 'group',
        role: 'member',
        profileCompleted: true,
        verificationStatus: 'submitted',
        joinedAt: new Date().toISOString(),
      });
    }
  }

  const participationTypes = activeCards.flatMap((c) => c.participationTypes || []);
  const activityIdentityMode: UserGamificationProfile['activityIdentityMode'] =
    existingOrgs.some((o) => o.type === 'organization')
      ? 'organization'
      : participationTypes.includes('group_leader') ||
        participationTypes.includes('group_member') ||
        existingOrgs.length > 0
      ? 'group'
      : prev?.activityIdentityMode || 'individual';

  const profile: UserGamificationProfile = {
    userId,
    fullName: `${user.firstName} ${user.lastName}`.trim() || 'عضو اشراق',
    username: socialProfile.username || `eshragh_${(user.phone || '1405').slice(-4)}`,
    province: user.province || 'ثبت نشده',
    isActive: true,
    registeredAt: user.createdAt || new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    personalIdentityStatus: personalVerified
      ? 'verified'
      : user.identifierValue
      ? 'submitted'
      : 'not_submitted',
    personalIdentityDocumentsCount: personalVerified ? 1 : 0,
    shahkarVerified: Boolean(user.shahkarVerified),
    educationTrack: user.seminaryStatus === 'seminary' ? 'seminary' : 'university',
    educationLevel,
    educationField: user.seminaryDegreeStatus || user.alternativeCertificate || '',
    educationStatus:
      educationLevel && personalVerified
        ? 'verified'
        : educationLevel
        ? 'submitted'
        : 'not_submitted',
    educationDocumentsCount: educationLevel ? 1 : 0,
    primaryRoleIds: prev?.primaryRoleIds?.length ? prev.primaryRoleIds : ['role-01'],
    skills: mergedSkills,
    environmentsTotal: allEnvs.length,
    environmentsVerified: verifiedEnvs.length,
    verifiedPlatformTypes: verifiedPlatforms,
    activityIdentityMode,
    activityProfileCompleted:
      activeCards.length > 0 || Boolean(prev?.activityProfileCompleted),
    organizations: existingOrgs,
    connections: prev?.connections || [],
    referrals: prev?.referrals || [],
    introductionsCount: prev?.introductionsCount || 0,
    collaborations: prev?.collaborations || [],
    currentLevelId: prev?.currentLevelId || null,
    unlockedCapabilities: prev?.unlockedCapabilities || [],
    specialTitles: prev?.specialTitles || [],
    eventInvitations: prev?.eventInvitations || [],
    unlockedMissionIds: prev?.unlockedMissionIds || [],
  };

  const { snapshot } = await apiMutate('/users/sync', 'POST', { profile }, (snap) => {
    const idx = snap.userProfiles.findIndex((u) => u.userId === profile.userId);
    if (idx >= 0) snap.userProfiles[idx] = profile;
    else snap.userProfiles.unshift(profile);
    syncAllUsersProgress(snap);
    return {};
  });

  // Emit idempotent milestone events based on verified platform state
  if (personalVerified) {
    await emitGamificationEvent({
      userId,
      eventType: 'PersonalIdentityVerified',
      trustTier: 'verified',
      payload: { shahkarVerified: profile.shahkarVerified },
      idempotencyKey: `milestone::PersonalIdentityVerified::${userId}`,
    });
  }
  if (verifiedEnvs.length > 0) {
    await emitGamificationEvent({
      userId,
      eventType: 'ActivityEnvironmentVerified',
      trustTier: 'verified',
      payload: { count: verifiedEnvs.length },
      idempotencyKey: `milestone::ActivityEnvironmentVerified::${userId}::${verifiedEnvs.length}`,
    });
  }

  return snapshot;
}

export function isUserProfileCompletedForPoints(user: UserProfile): boolean {
  if (user.shahkarVerified) return true;
  if (!user.identifierValue?.trim()) return false;
  if (!user.firstName?.trim() || !user.lastName?.trim()) return false;
  if (
    user.firstName.trim() === 'کاربر' ||
    /^کاربر/.test(user.firstName.trim()) ||
    /^کاربر/.test(user.lastName.trim())
  ) {
    return false;
  }
  return true;
}

export function hasRegisteredActivityForPoints(activity: ActivityRecord): boolean {
  return (
    activity.profileCards.some((c) => !c.archivedAt) ||
    activity.categories.length > 0 ||
    activity.description.trim().length >= 20
  );
}

/**
 * Idempotently syncs the user profile to the gamification engine and emits
 * the 3 configurable onboarding milestone events:
 *  - UserRegistered (default: 5 pts)
 *  - ProfileCompleted (default: 10 pts)
 *  - FirstActivityRegistered (default: 20 pts)
 */
export async function syncOnboardingMilestonePoints(
  user: UserProfile,
  activity: ActivityRecord,
  overrides?: { profileCompleted?: boolean; hasActivity?: boolean }
): Promise<GamificationDatabaseSnapshot> {
  let latestSnap = await syncLiveUserToGamification(user, activity);
  const userId = getGamificationUserId(user);

  const regRes = await emitGamificationEvent({
    userId,
    eventType: 'UserRegistered',
    trustTier: user.shahkarVerified ? 'verified' : 'self_declared',
    payload: { phone: user.phone, province: user.province },
    idempotencyKey: `Onboarding::UserRegistered::${userId}`,
  });
  latestSnap = regRes.snapshot;

  const profileCompleted =
    overrides?.profileCompleted ?? isUserProfileCompletedForPoints(user);
  if (profileCompleted) {
    const profRes = await emitGamificationEvent({
      userId,
      eventType: 'ProfileCompleted',
      trustTier: user.shahkarVerified ? 'verified' : 'self_declared',
      payload: { province: user.province, identifierType: user.identifierType },
      idempotencyKey: `Onboarding::ProfileCompleted::${userId}`,
    });
    latestSnap = profRes.snapshot;
  }

  const hasActivity = overrides?.hasActivity ?? hasRegisteredActivityForPoints(activity);
  if (hasActivity) {
    const actRes = await emitGamificationEvent({
      userId,
      eventType: 'FirstActivityRegistered',
      trustTier: 'documented',
      payload: { activityCount: Math.max(1, activity.profileCards.length) },
      idempotencyKey: `Onboarding::FirstActivityRegistered::${userId}`,
    });
    latestSnap = actRes.snapshot;
  }

  return latestSnap;
}

// ----------------------------------------------------------------------------
// CSV / Excel UTF-8 Export Utility
// ----------------------------------------------------------------------------
export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (cell: string | number) => {
    const s = String(cell ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const csv = '\uFEFF' + [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
