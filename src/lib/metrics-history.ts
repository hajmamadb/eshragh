import { sanitizeDigitsOnly } from './validation';
import {
  ChannelActivityPulse,
  ChannelMetrics,
  ChannelMetricsSnapshot,
  MetricsDetectionSource,
} from '../types/activity';

function parseIntMetric(raw?: string | number | null): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const clean = sanitizeDigitsOnly(String(raw || ''), 10);
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function computeEngagementPercent(members: number, views: number): number | null {
  if (members <= 0 || views <= 0) return null;
  const pct = (views / members) * 100;
  if (!Number.isFinite(pct) || pct > 500) return null;
  return Number(pct.toFixed(1));
}

function inferPulse(weeklyPosts: number): ChannelActivityPulse {
  if (weeklyPosts >= 14) return 'very_active';
  if (weeklyPosts >= 5) return 'active';
  if (weeklyPosts >= 2) return 'moderate';
  if (weeklyPosts >= 1) return 'low';
  return 'unknown';
}

export function getNormalizedMetricsHistory(
  metrics?: ChannelMetrics | null,
  seedKey = 'channel'
): ChannelMetricsSnapshot[] {
  if (!metrics) return [];

  if (Array.isArray(metrics.history) && metrics.history.length > 0) {
    return [...metrics.history].sort((a, b) => a.version - b.version);
  }

  const m = parseIntMetric(metrics.membersCount);
  const v = parseIntMetric(metrics.avgViewsLast30Posts);
  const p = parseIntMetric(metrics.avgPostsLastWeek);
  if (![metrics.membersCount, metrics.avgViewsLast30Posts, metrics.avgPostsLastWeek]
    .some(value => sanitizeDigitsOnly(String(value ?? ''), 10))) return [];
  return [{
    version: metrics.version || 1,
    recordedAt: metrics.detectedAt || new Date().toISOString(),
    membersCount: m,
    avgViewsLast30Posts: v,
    avgPostsLastWeek: p,
    engagementPercent: computeEngagementPercent(m, v),
    source: metrics.detectionSource || 'web_and_url',
    screenshotName: metrics.screenshotName,
  }];
}

export function buildNextVersionedMetrics(params: {
  previousMetrics?: ChannelMetrics;
  detectedMetrics?: Partial<ChannelMetrics> | null;
  seedKey: string;
  screenshotName?: string;
}) {
  const { previousMetrics, detectedMetrics, seedKey, screenshotName } = params;
  if (!detectedMetrics) return null;
  const history = getNormalizedMetricsHistory(previousMetrics, seedKey);
  const last = history.at(-1);
  const values = [detectedMetrics.membersCount, detectedMetrics.avgViewsLast30Posts,
    detectedMetrics.avgPostsLastWeek].map(value => sanitizeDigitsOnly(String(value ?? ''), 10));
  if (!values.some(Boolean)) return null;
  const members = Number(values[0] || last?.membersCount || 0);
  const views = Number(values[1] || last?.avgViewsLast30Posts || 0);
  const posts = Number(values[2] || last?.avgPostsLastWeek || 0);
  const source: MetricsDetectionSource = screenshotName ? 'screenshot_vision'
    : detectedMetrics.detectionSource || 'web_and_url';
  const latestSnapshot: ChannelMetricsSnapshot = {
    version: (last?.version || 0) + 1,
    recordedAt: new Date().toISOString(),
    membersCount: members,
    avgViewsLast30Posts: views,
    avgPostsLastWeek: posts,
    engagementPercent: computeEngagementPercent(members, views),
    source, screenshotName,
  };
  const metrics: ChannelMetrics = {
    ...previousMetrics, ...detectedMetrics,
    membersCount: String(members),
    avgViewsLast30Posts: String(views),
    avgPostsLastWeek: String(posts),
    engagementRate: latestSnapshot.engagementPercent === null ? undefined : latestSnapshot.engagementPercent + '%',
    activityPulse: detectedMetrics.activityPulse || inferPulse(posts),
    detectionSource: source, detectedAt: latestSnapshot.recordedAt,
    screenshotName, version: latestSnapshot.version, history: [...history, latestSnapshot],
  };
  return { metrics, latestSnapshot };
}
