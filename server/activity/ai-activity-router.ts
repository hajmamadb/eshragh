import express from 'express';
import { sendError, sendInternalError } from '../http/response';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  callActiveAiChatJson,
  isAiRateLimitError,
  isNoActiveAiModelError,
} from '../ai-models/client';
import { getAiModelsRepository } from '../ai-models/database';
import {
  buildDeterministicInteractiveQaTurn,
  buildDeterministicLinkAnalysis,
  buildDeterministicMetricsResult,
  buildDeterministicRoleDiagnosis,
} from '../ai-models/fallback-engine';
import { getRoleSkillsRepository } from '../role-skills/database';
import { getSmartDossierRepository, SmartDossierRepository } from '../smart-dossier/database';
import { requireAccess, resolveCallerIdentity } from '../auth/access-matrix';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { createSlidingWindowRateLimiter } from '../http/rate-limit';
import {
  buildPreReviewEvidenceAndFields,
  constrainRolesAndSkillsToCatalog,
  maskSensitivePii,
} from '../smart-dossier/pre-review-engine';
import {
  getOwnershipVerificationProvider,
  mapLegacyMethodToProvider,
} from '../smart-dossier/ownership-providers';
import {
  DEFAULT_CARD_PREVIEW_PARAMETERS,
  DEFAULT_SMART_CLARIFICATION_PLAYBOOK,
  getRoleReportTemplate,
  humanizePersianDisplayToken,
  normalizeRoleNameCanonical,
  resolveCertaintyQuestionRule,
  searchSmartSkillCatalog,
} from '../../src/lib/smart-dossier-engine';
import {
  parseCompactCountServer,
  inferActivityPulseFromWeeklyServer,
  sanitizeNumericMetricServer,
  computeEngagementRateServer,
} from './metrics';
import {
  extractJsonObject,
  isQuotaExhaustedError,
  callWithTransientRetry,
} from '../ai-models/response-utils';
import { sendAiUpstreamError } from '../http/response';

interface RoleCatalogItem {
  id: string;
  title: string;
  domains: Array<{
    id: string;
    title: string;
    specialties: Array<{
      id: string;
      title: string;
      tendencies: Array<{ id: string; title: string }>;
    }>;
  }>;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Legacy hardcoded ISMC qwen38 client removed; AI models are managed dynamically via
// server/ai-models/database.ts & server/ai-models/client.ts (with qwen38 disabled by default).

const SAFE_HANDLE_REGEX = /^[A-Za-z0-9._-]{2,64}$/;

interface CrawledChannelData {
  snippet: string | null;
  extractedTitle?: string;
  extractedMetrics?: {
    membersCount: string;
    avgViewsLast30Posts: string;
    avgPostsLastWeek: string;
    engagementRate?: string;
    activityPulse?: 'very_active' | 'active' | 'moderate' | 'low' | 'unknown';
    metricsNote: string;
  };
}



async function crawlPublicChannelServer(safeUrl: string): Promise<CrawledChannelData> {
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const segments = parsed.pathname.split('/').filter(Boolean);

    // Strict static allowlist of public social/messenger preview pages only (no arbitrary host fetching)
    let targetFetchUrl: string | null = null;
    if (host === 't.me' || host === 'telegram.me') {
      const handle = segments[0] === 's' ? segments[1] : segments[0];
      if (handle && SAFE_HANDLE_REGEX.test(handle)) {
        targetFetchUrl = `https://t.me/s/${encodeURIComponent(handle)}`;
      }
    } else if (host === 'eitaa.com') {
      const handle = segments[0];
      if (handle && SAFE_HANDLE_REGEX.test(handle)) {
        targetFetchUrl = `https://eitaa.com/${encodeURIComponent(handle)}`;
      }
    } else if (host === 'ble.ir') {
      const handle = segments[0];
      if (handle && SAFE_HANDLE_REGEX.test(handle)) {
        targetFetchUrl = `https://ble.ir/${encodeURIComponent(handle)}`;
      }
    } else if (host === 'aparat.com') {
      const handle = segments[0];
      if (handle && SAFE_HANDLE_REGEX.test(handle)) {
        targetFetchUrl = `https://www.aparat.com/${encodeURIComponent(handle)}`;
      }
    } else if (host === 'rubika.ir') {
      const handle = segments[0];
      if (handle && SAFE_HANDLE_REGEX.test(handle)) {
        targetFetchUrl = `https://rubika.ir/${encodeURIComponent(handle)}`;
      }
    } else if (host === 'splus.ir') {
      const handle = segments[0];
      if (handle && SAFE_HANDLE_REGEX.test(handle)) {
        targetFetchUrl = `https://splus.ir/${encodeURIComponent(handle)}`;
      }
    }

    if (!targetFetchUrl) return { snippet: null };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(targetFetchUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; EshraghPublicCrawler/2.0)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'fa-IR,fa;q=0.9,en;q=0.8',
        },
        signal: controller.signal,
      });

      if (!res.ok) return { snippet: null };
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return { snippet: null };
      }

      const html = (await res.text()).slice(0, 240_000);

      // Extract meta tags (title, description, og:title, og:description)
      const metaMatches: string[] = [];
      let extractedTitle: string | undefined;
      const ogTitleMatch = html.match(
        /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,160})["'][^>]*>/i
      );
      if (ogTitleMatch?.[1]) extractedTitle = ogTitleMatch[1].trim();
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch?.[1]) {
        const cleanT = titleMatch[1].replace(/\s+/g, ' ').trim();
        metaMatches.push(`Title: ${cleanT}`);
        if (!extractedTitle) extractedTitle = cleanT.slice(0, 90);
      }

      const metaRegex =
        /<meta[^>]+(?:name|property)=["'](?:description|og:title|og:description)["'][^>]+content=["']([^"']{1,400})["'][^>]*>/gi;
      let m: RegExpExecArray | null;
      while ((m = metaRegex.exec(html)) !== null) {
        metaMatches.push(m[1].trim());
      }

      // Structured numeric extraction by crawler
      const extraLines: string[] = [];
      let membersNum: number | null = null;

      const tgCounter = html.match(/class=["']tgme_header_counter["'][^>]*>([^<]+)</i);
      if (tgCounter?.[1]) {
        extraLines.push(`Subscribers: ${tgCounter[1].trim()}`);
        membersNum = parseCompactCountServer(tgCounter[1]);
      }

      // Parse recent post views
      const viewRegex = /class=["']tgme_widget_message_views["'][^>]*>([^<]+)</gi;
      const viewsRaw: string[] = [];
      const viewNums: number[] = [];
      let vm: RegExpExecArray | null;
      while ((vm = viewRegex.exec(html)) !== null && viewsRaw.length < 30) {
        const vStr = vm[1].trim();
        viewsRaw.push(vStr);
        const parsedV = parseCompactCountServer(vStr);
        if (parsedV) viewNums.push(parsedV);
      }
      if (viewsRaw.length > 0) {
        extraLines.push(`Recent post views (${viewsRaw.length} posts): ${viewsRaw.join(', ')}`);
      }
      const avgViewsNum =
        viewNums.length > 0
          ? Math.round(viewNums.reduce((a, b) => a + b, 0) / viewNums.length)
          : null;

      // Parse recent post timestamps to compute posts per week
      const dateRegex = /<time[^>]+datetime=["']([^"']+)["']/gi;
      const dates: string[] = [];
      const timestamps: number[] = [];
      let dm: RegExpExecArray | null;
      while ((dm = dateRegex.exec(html)) !== null && dates.length < 30) {
        const dStr = dm[1].trim();
        dates.push(dStr);
        const ts = Date.parse(dStr);
        if (Number.isFinite(ts)) timestamps.push(ts);
      }
      if (dates.length > 0) {
        extraLines.push(`Recent post timestamps (${dates.length}): ${dates.slice(-15).join(', ')}`);
      }

      let weeklyPostsNum: number | null = null;
      if (timestamps.length >= 2) {
        const sortedTs = [...timestamps].sort((a, b) => a - b);
        const spanDays = Math.max(
          1,
          (sortedTs[sortedTs.length - 1] - sortedTs[0]) / (1000 * 60 * 60 * 24)
        );
        weeklyPostsNum = Math.max(1, Math.round((sortedTs.length / spanDays) * 7));
      }

      // Plain text excerpt for Eitaa / Bale / Aparat / Rubika / Telegram bio & counters
      const stripped = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;|&amp;|&quot;|&#39;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 2600);

      // Generic Persian/English subscriber/follower regex on stripped text when platform-specific counter absent
      if (!membersNum && stripped) {
        const genericSubMatch = stripped.match(
          /([\d۰-۹.,٬]+\s*(?:[kKmM]|هزار|میلیون)?)\s*(?:عضو|اعضا|ممبر|دنبال[\u200c\s]?کننده|مشترک|subscribers?|followers?|members?)/i
        );
        if (genericSubMatch?.[1]) {
          membersNum = parseCompactCountServer(genericSubMatch[1]);
        }
      }

      const membersStr = membersNum ? String(membersNum) : '';
      const viewsStr = avgViewsNum ? String(avgViewsNum) : '';
      const postsStr = weeklyPostsNum ? String(weeklyPostsNum) : '';
      const hasCrawlerNums = Boolean(membersStr || viewsStr || postsStr);

      if (hasCrawlerNums) {
        extraLines.push(
          `[آمار استخراج‌شده مستقیم توسط کرالر]: اعضا=${membersStr || 'نامشخص'} | میانگین بازدید=${
            viewsStr || 'نامشخص'
          } | انتشار هفتگی=${postsStr || 'نامشخص'}`
        );
      }

      const combined = [
        `[پیش‌نمایش عمومی خوانده‌شده توسط کرالر از ${targetFetchUrl}]`,
        ...metaMatches.slice(0, 4),
        ...extraLines,
        stripped ? `متن صفحه: ${stripped}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      return {
        snippet: combined.length > 40 ? combined.slice(0, 4000) : null,
        extractedTitle,
        extractedMetrics: hasCrawlerNums
          ? {
              membersCount: membersStr,
              avgViewsLast30Posts: viewsStr,
              avgPostsLastWeek: postsStr,
              engagementRate: computeEngagementRateServer(membersStr, viewsStr),
              activityPulse: weeklyPostsNum
                ? inferActivityPulseFromWeeklyServer(weeklyPostsNum)
                : 'unknown',
              metricsNote: 'آمار به‌صورت خودکار توسط کرالر از صفحه عمومی کانال استخراج شد.',
            }
          : undefined,
      };
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return { snippet: null };
  }
}

async function fetchPublicChannelSnippetServer(safeUrl: string): Promise<string | null> {
  const res = await crawlPublicChannelServer(safeUrl);
  return res.snippet;
}


const PRIVATE_OR_LOCAL_HOST_SERVER_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|::1|\[::1\]|172\.(1[6-9]|2\d|3[0-1])\.)/i;

function normalizeSafeHttpUrlServer(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 500) return null;
  if (/^(javascript|data|vbscript|file|ftp):/i.test(trimmed)) return null;
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || host.endsWith('.local') || host.endsWith('.internal')) {
      return null;
    }
    if (PRIVATE_OR_LOCAL_HOST_SERVER_REGEX.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function detectPlatformServer(safeUrl: string): {
  platform: string;
  platformLabel: string;
  handleOrDomain: string;
} {
  const parsed = new URL(safeUrl);
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  const pathParts = parsed.pathname.split('/').filter(Boolean);
  const firstSegment = pathParts[0] ? `@${pathParts[0].replace(/^@/, '')}` : host;

  if (host === 'eitaa.com' || host.endsWith('.eitaa.com') || host === 'eitaa.ir') {
    return { platform: 'eitaa', platformLabel: 'پیام‌رسان ایتا', handleOrDomain: firstSegment };
  }
  if (host === 'ble.ir' || host.endsWith('.ble.ir') || host === 'bale.ai') {
    return { platform: 'bale', platformLabel: 'پیام‌رسان بله', handleOrDomain: firstSegment };
  }
  if (host === 'rubika.ir' || host.endsWith('.rubika.ir')) {
    return { platform: 'rubika', platformLabel: 'روبیکا', handleOrDomain: firstSegment };
  }
  if (host === 'splus.ir' || host.endsWith('.splus.ir')) {
    return { platform: 'soroush', platformLabel: 'سروش‌پلاس', handleOrDomain: firstSegment };
  }
  if (host === 't.me' || host === 'telegram.me' || host.endsWith('.t.me')) {
    return { platform: 'telegram', platformLabel: 'تلگرام', handleOrDomain: firstSegment };
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return { platform: 'instagram', platformLabel: 'اینستاگرام', handleOrDomain: firstSegment };
  }
  if (host === 'aparat.com' || host.endsWith('.aparat.com')) {
    return { platform: 'aparat', platformLabel: 'آپارات', handleOrDomain: firstSegment };
  }
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
    return { platform: 'youtube', platformLabel: 'یوتیوب', handleOrDomain: firstSegment };
  }
  if (host === 'virgool.io' || host.endsWith('.virgool.io')) {
    return { platform: 'virgool', platformLabel: 'ویرگول', handleOrDomain: firstSegment };
  }
  if (host === 'x.com' || host === 'twitter.com') {
    return { platform: 'x_twitter', platformLabel: 'شبکه ایکس (X)', handleOrDomain: firstSegment };
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return { platform: 'linkedin', platformLabel: 'لینکدین', handleOrDomain: host };
  }
  return { platform: 'website', platformLabel: 'وب‌سایت', handleOrDomain: host };
}


const VALID_ACTIVITY_CATEGORIES = new Set([
  'media_content',
  'social_media_mgmt',
  'religious_propagation',
  'teaching_training',
  'religious_research',
  'art_production',
  'film_documentary',
  'graphic_design',
  'programming_tech',
  'cultural_mgmt',
  'social_organizational',
  'executive_support',
  'group_activity',
  'other_activity',
]);

const VALID_EXPERIENCE = new Set(['under_1', '1_to_3', '3_to_5', '5_to_10', 'over_10']);

const VALID_PARTICIPATION = new Set([
  'individual',
  'group_member',
  'group_leader',
  'independent',
  'project_based',
  'volunteer',
]);

const VALID_AUDIENCES = new Set([
  'children_teens',
  'youth',
  'family',
  'general_public',
  'seminary_scholars',
  'cultural_media_activists',
  'managers_officials',
  'other_groups',
]);

const LINK_PREVIEW_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'عنوان حرفه‌ای و کوتاه کارت فعالیت به فارسی (حداکثر ۶۰ کاراکتر)',
    },
    summary: {
      type: Type.STRING,
      description: 'خلاصه ۲ تا ۳ جمله‌ای از فعالیت کنشگر بر اساس لینک‌ها و توضیحات به فارسی روان',
    },
    roleHint: {
      type: Type.STRING,
      description: 'یک عبارت کوتاه برای توصیف مسئولیت محوری کاربر در این فعالیت',
    },
    detectedRole: {
      type: Type.STRING,
      description: 'نقش اصلی تشخیص‌داده‌شده از بانک نقش‌های اشراق (مانند آفرینشگر، توزیعگر، متفکر رسانه، پیشران، تعاملگر، سفیر، مرجع پاسخ، فناور)',
    },
    detectedSkills: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۳ تا ۵ مهارت تخصصی تشخیص‌داده‌شده به صورت خودکار به فارسی',
    },
    contentTopics: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۲ تا ۵ موضوع محتوایی فعالیت تشخیص‌داده‌شده به صورت خودکار (مانند معارف اسلامی، پاسخ به شبهات، خانواده، سواد رسانه)',
    },
    categories: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۱ تا ۴ شناسه از دسته‌های مجاز فعالیت',
    },
    experience: {
      type: Type.STRING,
      description: 'یکی از under_1 | 1_to_3 | 3_to_5 | 5_to_10 | over_10 یا رشته خالی در صورت نامشخص بودن',
    },
    experienceBasis: {
      type: Type.STRING,
      description: 'مبنای دقیق تشخیص سابقه فعالیت (مثلاً اشاره به مدت فعالیت در توضیحات، تاریخ ایجاد کانال یا عدم دسترسی به تاریخچه)',
    },
    participationTypes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۱ تا ۳ مورد از individual | group_member | group_leader | independent | project_based | volunteer',
    },
    participationBasis: {
      type: Type.STRING,
      description: 'مبنای دقیق تشخیص نوع مشارکت (مثلاً اداره کانال توسط تیم، مسئولیت مدیریت صفحه یا فعالیت فردی و مستقل)',
    },
    audiences: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۱ تا ۳ مورد از children_teens | youth | family | general_public | seminary_scholars | cultural_media_activists | managers_officials | other_groups',
    },
    outputs: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '۲ تا ۴ خروجی یا دستاورد مشخص این فعالیت به فارسی',
    },
    channelMetrics: {
      type: Type.OBJECT,
      properties: {
        membersCount: {
          type: Type.STRING,
          description: 'فقط رقم عددی تعداد ممبرها/اعضا در صورت وجود در لینک یا توضیحات؛ در غیر این صورت رشته خالی ""',
        },
        avgViewsLast30Posts: {
          type: Type.STRING,
          description: 'فقط رقم عددی میانگین بازدید ۳۰ پست اخیر کانال در صورت وجود در لینک یا توضیحات؛ در غیر این صورت رشته خالی ""',
        },
        avgPostsLastWeek: {
          type: Type.STRING,
          description: 'فقط رقم عددی میانگین تعداد پست منتشرشده در ۱ هفته اخیر در صورت وجود در لینک یا توضیحات؛ در غیر این صورت رشته خالی ""',
        },
        metricsNote: {
          type: Type.STRING,
          description: 'توضیح کوتاه و صادقانه درباره مبنای استخراج آمار کانال (یا اعلام عدم دسترسی عمومی برای تکمیل توسط کاربر)',
        },
      },
      required: ['membersCount', 'avgViewsLast30Posts', 'avgPostsLastWeek', 'metricsNote'],
    },
    environmentTitles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          url: { type: Type.STRING },
          title: { type: Type.STRING },
        },
        required: ['url', 'title'],
      },
      description: 'عنوان فارسی خوانا برای هر یک از لینک‌های ارسالی',
    },
    environmentMetrics: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          url: { type: Type.STRING },
          membersCount: {
            type: Type.STRING,
            description: 'فقط رقم عددی تعداد ممبر/دنبال‌کننده مختص همین لینک یا رشته خالی ""',
          },
          avgViewsLast30Posts: {
            type: Type.STRING,
            description: 'فقط رقم عددی میانگین بازدید ۳۰ پست اخیر مختص همین لینک یا رشته خالی ""',
          },
          avgPostsLastWeek: {
            type: Type.STRING,
            description: 'فقط رقم عددی میانگین پست منتشره ۱ هفته اخیر مختص همین لینک یا رشته خالی ""',
          },
          metricsNote: {
            type: Type.STRING,
            description: 'توضیح کوتاه و صادقانه درباره آمار همین لینک',
          },
        },
        required: ['url', 'membersCount', 'avgViewsLast30Posts', 'avgPostsLastWeek', 'metricsNote'],
      },
      description: 'آمار تفکیک‌شده (تعداد ممبر، میانگین بازدید ۳۰ پست اخیر و میانگین پست هفتگی) مختص هر لینک شبکه اجتماعی یا پیام‌رسان',
    },
    aiConfidence: {
      type: Type.STRING,
      description: 'یکی از high | medium | low',
    },
    aiReasoning: {
      type: Type.STRING,
      description: 'توضیح کوتاه ۱ تا ۲ جمله‌ای درباره نحوه استخراج کارت فعالیت از لینک‌ها و توضیحات',
    },
  },
  required: [
    'title',
    'summary',
    'roleHint',
    'detectedRole',
    'detectedSkills',
    'contentTopics',
    'categories',
    'experienceBasis',
    'participationTypes',
    'participationBasis',
    'audiences',
    'outputs',
    'channelMetrics',
    'aiConfidence',
    'aiReasoning',
  ],
};


const VALID_ACTIVITY_PULSES = new Set(['very_active', 'active', 'moderate', 'low', 'unknown']);
const VALID_METRICS_SOURCES = new Set([
  'web_and_url',
  'screenshot_vision',
  'description',
  'manual',
  'unavailable',
]);
const ALLOWED_SCREENSHOT_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);



function extractGroundingSourcesServer(response: unknown): Array<{ title: string; url: string }> {
  const rec = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
      };
    }>;
  };
  const chunks = rec?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const results: Array<{ title: string; url: string }> = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (!uri) continue;
    const safeUrl = normalizeSafeHttpUrlServer(uri);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    const title =
      typeof chunk?.web?.title === 'string' && chunk.web.title.trim()
        ? chunk.web.title.trim().slice(0, 100)
        : new URL(safeUrl).hostname.replace(/^www\./i, '');
    results.push({ title, url: safeUrl });
    if (results.length >= 5) break;
  }
  return results;
}


function buildTelegramPreviewHint(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host !== 't.me' && host !== 'telegram.me') return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length === 1 && /^[A-Za-z0-9_]{3,64}$/.test(segments[0])) {
      return `https://t.me/s/${segments[0]}`;
    }
    if (segments[0] === 's' && segments[1]) {
      return `https://t.me/s/${segments[1]}`;
    }
    return null;
  } catch {
    return null;
  }
}

const METRICS_DETECTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    membersCount: {
      type: Type.STRING,
      description: 'فقط رقم عددی تعداد ممبرها/دنبال‌کنندگان/اعضا (مثلاً "14500") یا رشته خالی "" در صورت نبود داده واقعی',
    },
    avgViewsLast30Posts: {
      type: Type.STRING,
      description: 'فقط رقم عددی میانگین بازدید ۳۰ پست اخیر (یا میانگین پست‌های اخیر قابل مشاهده) یا رشته خالی "" در صورت نبود داده واقعی',
    },
    avgPostsLastWeek: {
      type: Type.STRING,
      description: 'فقط رقم عددی تعداد یا میانگین پست منتشرشده در ۱ هفته اخیر یا رشته خالی "" در صورت نبود داده واقعی',
    },
    activityPulse: {
      type: Type.STRING,
      description: 'یکی از very_active | active | moderate | low | unknown',
    },
    detectionSource: {
      type: Type.STRING,
      description: 'یکی از screenshot_vision | web_and_url | description | unavailable',
    },
    confidence: {
      type: Type.STRING,
      description: 'یکی از high | medium | low',
    },
    metricsNote: {
      type: Type.STRING,
      description: 'توضیح کوتاه، شفاف و صادقانه به فارسی درباره منبع استخراج آمار، نحوه محاسبه میانگین یا علت عدم دسترسی عمومی',
    },
  },
  required: [
    'membersCount',
    'avgViewsLast30Posts',
    'avgPostsLastWeek',
    'activityPulse',
    'detectionSource',
    'confidence',
    'metricsNote',
  ],
};

const VALID_ATTACHMENT_CATEGORIES = new Set(['image', 'video', 'audio', 'document', 'other']);
const VALID_REQUIREMENT_CATEGORIES = new Set([
  'identity',
  'portfolio',
  'channel_activity',
  'skill_proof',
  'content_standard',
]);
const VALID_REQUIREMENT_STATUSES = new Set(['met', 'pending', 'needs_action']);
const VALID_CLARIFICATION_TARGETS = new Set([
  'role',
  'specialty',
  'tendency',
  'skills',
  'experience',
  'participation',
  'audience',
  'dates',
  'format',
  'requirements',
]);

const ESHRAGH_ROLE_DEFINITIONS: Record<string, string> = {
  آفرینشگر:
    'تولیدکننده مستقیم آثار رسانه‌ای (ویدئو، پادکست، گرافیک، موشن، متن یا روایت خلاقانه) که خلق و اجرای اثر را بر عهده دارد.',
  توزیعگر:
    'اداره‌کننده کانال، صفحه، گروه یا شبکه انتشار که مسئولیت بازنشر هدفمند، زمان‌بندی، رشد مخاطب و رساندن محتوا به جامعه هدف را بر عهده دارد.',
  'متفکر رسانه':
    'تحلیلگر، ایده‌پرداز و نظریه‌پرداز رسانه‌ای که راهبرد محتوایی، تحلیل گفتمان، جریان‌شناسی و مهندسی پیام را هدایت می‌کند.',
  پیشران:
    'راهبر تیم، مدیر مجموعه یا هدایت‌کننده پویش‌ها و کنشگران رسانه‌ای که شبکه‌سازی، هماهنگی گروه‌ها و پیشبرد پروژه‌های جمعی را مدیریت می‌کند.',
  تعاملگر:
    'کنشگر فعال در گفت‌وگوی مستقیم با مخاطبان، پاسخ‌گویی در بخش نظرات، مدیریت تعاملات اجتماعی و اقناع مخاطب در فضای عمومی.',
  سفیر:
    'معرفی‌کننده گفتمان و شبکه‌های کنشگری در محافل جدید، پل ارتباطی میان زیست‌بوم‌های مختلف و جذب ظرفیت‌های تازه.',
  'مرجع پاسخگو':
    'پاسخ‌گوی تخصصی و مستند به شبهات، پرسش‌های دینی، فکری، تربیتی یا اجتماعی با تکیه بر دانش پژوهشی و حوزوی/تخصصی.',
  فناور:
    'طراح و توسعه‌دهنده ابزارهای دیجیتال، وب‌سایت، ربات، هوش مصنوعی یا زیرساخت‌های فنی برای تسهیل و ارتقای کنشگری رسانه‌ای.',
};

function getRoleDefinitionServer(roleName: string): string {
  const clean = roleName.trim();
  if (ESHRAGH_ROLE_DEFINITIONS[clean]) return ESHRAGH_ROLE_DEFINITIONS[clean];
  for (const [key, def] of Object.entries(ESHRAGH_ROLE_DEFINITIONS)) {
    if (clean.includes(key)) return def;
  }
  return `نقش تخصصی «${clean}» در زیست‌بوم کنشگری رسانه‌ای اشراق با مسئولیت اجرای مستمر و اثرگذار در این حوزه.`;
}

interface SanitizedAttachmentServer {
  id: string;
  name: string;
  mimeType: string;
  category: 'image' | 'video' | 'audio' | 'document' | 'other';
  sizeKb: number;
  durationLabel?: string;
  dimensionsLabel?: string;
  textExcerpt?: string;
}

interface SanitizedRequirementServer {
  id: string;
  title: string;
  description: string;
  category: 'identity' | 'portfolio' | 'channel_activity' | 'skill_proof' | 'content_standard';
  status: 'met' | 'pending' | 'needs_action';
  aiDecision: 'verified_ai' | 'requires_docs_dashboard' | 'deferred_env_ownership' | 'not_eligible';
  confidencePercent: number;
  basis: string;
}

interface SanitizedRoleSkillVerdictServer {
  id: string;
  itemType: 'role' | 'skill';
  name: string;
  definition: string;
  confidencePercent: number;
  status: 'confirmed_ai' | 'user_claimed_needs_docs' | 'rejected_ai';
  reasoning: string;
  requiredDocumentHint?: string;
}

interface SanitizedClarificationQuestionServer {
  id: string;
  question: string;
  reason: string;
  targetField:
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
  options: Array<{
    id: string;
    label: string;
    hint?: string;
    claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
  }>;
}

function buildDefinitiveRequirementsServer(
  verdicts: SanitizedRoleSkillVerdictServer[],
  hasLinks: boolean,
  hasAttachments: boolean,
  hasMetrics: boolean
): SanitizedRequirementServer[] {
  const confirmedItems = verdicts.filter((v) => v.status === 'confirmed_ai');
  const docsItems = verdicts.filter((v) => v.status === 'user_claimed_needs_docs');
  const rejectedItems = verdicts.filter((v) => v.status === 'rejected_ai');

  const list: SanitizedRequirementServer[] = [];

  if (confirmedItems.length > 0) {
    const names = confirmedItems.map((i) => i.name).join('، ');
    const avgConf = Math.round(
      confirmedItems.reduce((s, i) => s + i.confidencePercent, 0) / confirmedItems.length
    );
    list.push({
      id: 'req-ai-confirmed-roles',
      title: `احراز قطعی نقش و مهارت توسط هوش مصنوعی (${names})`,
      description:
        'تحلیل لینک‌ها، پیوست‌ها و شواهد فعالیت با اطمینان بالای ۹۰ درصد صلاحیت این نقش‌ها/مهارت‌ها را به‌طور قطعی تأیید کرد.',
      category: 'skill_proof',
      status: 'met',
      aiDecision: 'verified_ai',
      confidencePercent: Math.max(90, avgConf),
      basis: confirmedItems[0].reasoning,
    });
  }

  if (docsItems.length > 0) {
    const names = docsItems.map((i) => i.name).join('، ');
    list.push({
      id: 'req-dashboard-docs',
      title: `ارسال مستندات احراز برای «${names}» در داشبورد`,
      description:
        'این نقش/مهارت با تعریف رسمی توسط شما تأیید شد. پس از ثبت فعالیت، پیام ارسال مستندات (نمونه‌کار، گواهی یا شاهد اجرایی) در داشبورد شما فعال می‌شود.',
      category: 'portfolio',
      status: 'needs_action',
      aiDecision: 'requires_docs_dashboard',
      confidencePercent: Math.min(89, docsItems[0].confidencePercent || 75),
      basis: 'بر اساس تأیید شما در مرحله رفع ابهام؛ تکمیل مستندات در داشبورد الزامی است.',
    });
  }

  if (hasLinks) {
    list.push({
      id: 'req-env-ownership-dashboard',
      title: 'احراز مالکیت محیط فعالیت (مرحله پسینی در داشبورد)',
      description:
        'مالکیت کانال، صفحه یا وب‌سایت معرفی‌شده در این مرحله مانع ثبت نیست و پس از ذخیره کارت، از بخش «وضعیت احراز» در داشبورد کاربری انجام می‌شود.',
      category: 'identity',
      status: 'pending',
      aiDecision: 'deferred_env_ownership',
      confidencePercent: 100,
      basis: 'فرآیند احراز مالکیت محیط به‌صورت پسینی در داشبورد کاربری طراحی شده است.',
    });
  }

  list.push({
    id: 'req-demographics-crawler',
    title: 'استخراج خودکار آمار و دموگرافی توسط کرالر و هوش مصنوعی',
    description: hasMetrics
      ? 'آمار مخاطبان، بازدید، تداوم انتشار و شاخص‌های دموگرافی به‌طور خودکار توسط کرالر و هوش مصنوعی تکمیل شد.'
      : 'مشخصات دموگرافی مخاطبان بر اساس محتوای لینک و پیوست‌ها توسط هوش مصنوعی تحلیل شد و همگام‌سازی دوره‌ای کرالر فعال است.',
    category: 'channel_activity',
    status: hasMetrics || hasAttachments ? 'met' : 'pending',
    aiDecision: 'verified_ai',
    confidencePercent: hasMetrics ? 95 : 90,
    basis: hasMetrics
      ? 'داده‌های عددی کانال توسط کرالر عمومی و تحلیلگر qwen38 استخراج و ثبت شد.'
      : 'تحلیل دموگرافی مخاطبان و نبض فعالیت توسط موتور هوش مصنوعی انجام شد.',
  });

  if (rejectedItems.length > 0) {
    const names = rejectedItems.map((i) => i.name).join('، ');
    list.push({
      id: 'req-ai-rejected-roles',
      title: `عدم احراز قطعی برای «${names}»`,
      description:
        'بر اساس تحلیل هوش مصنوعی و پاسخ‌های مرحله رفع ابهام، شرایط احراز این عنوان در این فعالیت برقرار نبود و از فهرست نقش‌های اعطایی کنار گذاشته شد.',
      category: 'content_standard',
      status: 'needs_action',
      aiDecision: 'not_eligible',
      confidencePercent: 95,
      basis: rejectedItems[0].reasoning,
    });
  }

  return list;
}

function enrichClarificationQuestionFromSmartDossier(
  q: SanitizedClarificationQuestionServer,
  fallbackRole: string
): SanitizedClarificationQuestionServer {
  try {
    const repo = getSmartDossierRepository();
    const policy = repo.getPolicy();
    const catalog = repo.listCatalog();
    const rawName = normalizeRoleNameCanonical(q.itemName || '');
    const normalizedQuestion = q.question.replace(/«مرجع پاسخ»/g, '«مرجع پاسخگو»');
    const normalizedOptions = q.options.map((o) => ({
      ...o,
      label: o.label.replace(/«مرجع پاسخ»/g, '«مرجع پاسخگو»'),
    }));

    if (q.itemType === 'general') {
      return {
        ...q,
        question: normalizedQuestion,
        itemName: undefined,
        itemDefinition: undefined,
        options: normalizedOptions,
      };
    }

    const queryText = rawName || normalizedQuestion;
    const hits = searchSmartSkillCatalog(queryText, catalog, policy, 1);
    const matchedSkill = q.itemType === 'skill' ? hits[0]?.entry : undefined;
    const effectiveRole = normalizeRoleNameCanonical(
      q.itemType === 'role' && rawName
        ? rawName
        : matchedSkill?.role || fallbackRole || 'آفرینشگر'
    );
    const template = getRoleReportTemplate(policy, effectiveRole);

    const catalogPath = matchedSkill
      ? [matchedSkill.role, matchedSkill.domain, matchedSkill.specialty, matchedSkill.tendency]
          .filter(Boolean)
          .join(' ← ')
      : effectiveRole;

    const canonicalSkillName =
      q.itemType === 'skill' && matchedSkill?.officialTitle
        ? matchedSkill.officialTitle
        : rawName || q.itemName;

    const isGenericDef =
      !q.itemDefinition ||
      q.itemDefinition.includes('مهارت تخصصی «') ||
      q.itemDefinition.length < 25;

    const enrichedDefinition =
      isGenericDef && matchedSkill?.simpleDefinition
        ? matchedSkill.simpleDefinition
        : q.itemDefinition;

    const requiredDocs = [
      ...template.requiredDocuments,
      ...(matchedSkill?.requiredPortfolio && !matchedSkill.requiredPortfolio.startsWith('نمونه‌کار مرتبط با')
        ? [`نمونه‌کار: ${matchedSkill.requiredPortfolio}`]
        : []),
    ];

    return {
      ...q,
      question:
        q.itemType === 'skill' && matchedSkill?.officialTitle && rawName && rawName !== matchedSkill.officialTitle
          ? `آیا مهارت شما مطابق کاتالوگ، «${matchedSkill.officialTitle}» است؟`
          : normalizedQuestion,
      itemName: canonicalSkillName,
      itemDefinition: enrichedDefinition,
      catalogPath,
      requiredReportTitle: template.mainReportTitle,
      requiredDocuments: requiredDocs.slice(0, 3),
      privacyNotice: policy.privacyNoticeText,
      allowEvidenceInput: true,
      options: normalizedOptions,
    };
  } catch {
    return q;
  }
}

function buildBehavioralDisambiguationQuestion(
  topicLabel: string,
  matchedSkill?: { role: string; officialTitle: string; domain: string; specialty: string },
  fallbackRole?: string
): SanitizedClarificationQuestionServer {
  try {
    const repo = getSmartDossierRepository();
    const policy = repo.getPolicy();
    const matchedRule = resolveCertaintyQuestionRule(policy, {
      role: matchedSkill?.role || fallbackRole,
      domain: matchedSkill?.domain,
      skill: matchedSkill?.officialTitle,
    });
    if (matchedRule && matchedRule.options.length >= 2) {
      return {
        id: `clarify-rule-${matchedRule.id}`,
        question: matchedRule.questionText,
        reason:
          matchedRule.reasonHint ||
          'با انتخاب کار واقعی خود، همیار هوشمند مسیر دقیق مهارت شما را قطعی می‌کند.',
        targetField: 'role',
        itemType: 'general',
        multiSelect: matchedRule.multiSelect,
        options: matchedRule.options.slice(0, 5).map((opt, idx) => ({
          id: opt.id || `opt-rule-${idx + 1}`,
          label: opt.label,
          hint: opt.hint,
          claimAction: 'clarify',
        })),
      };
    }
  } catch {
    // fallback to generic behavioral question
  }

  const cleanTopic = (topicLabel || '').trim().slice(0, 50);
  const question = cleanTopic
    ? `در فعالیت «${cleanTopic}»، کار اصلی خود شما دقیقاً کدام است؟`
    : 'در این فعالیت، کار اصلی خود شما دقیقاً کدام است؟';

  return {
    id: 'clarify-behavioral-action',
    question,
    reason: 'با انتخاب کار واقعی خود، همیار هوشمند مسیر دقیق مهارت شما را به‌صورت خودکار تشخیص می‌دهد.',
    targetField: 'role',
    itemType: 'general',
    multiSelect: true,
    options: [
      {
        id: 'opt-act-create',
        label: matchedSkill?.officialTitle
          ? `تولید یا اجرای مستقیم اثر (مثلاً ${matchedSkill.officialTitle})`
          : 'تولید یا اجرای مستقیم اثر (نوشتن، اجرا، ضبط، طراحی یا ساخت محصول)',
        hint: 'خودم محتوا، صوت، ویدئو، متن یا اثر را خلق یا اجرا می‌کنم',
        claimAction: 'clarify',
      },
      {
        id: 'opt-act-distribute',
        label: 'انتشار و مدیریت کانال، صفحه یا سایت',
        hint: 'محتوا را در ایتا، بله، روبیکا، تلگرام، اینستاگرام یا سایت منتشر می‌کنم',
        claimAction: 'clarify',
      },
      {
        id: 'opt-act-engage',
        label: 'پاسخ‌گویی، گفت‌وگو، تعامل با مخاطب یا پژوهش و آموزش',
        hint: 'پاسخ به پرسش‌ها و شبهات، مدیریت جمع، تدریس یا تحلیل محتوا',
        claimAction: 'clarify',
      },
      {
        id: 'opt-act-lead-tech',
        label: 'هماهنگی مراسم/تیم، شبکه‌سازی یا کار فنی و نرم‌افزاری',
        hint: 'مدیریت پروژه و هیئت، ارتباط‌سازی یا طراحی و پشتیبانی فنی',
        claimAction: 'clarify',
      },
    ],
  };
}

function buildOptionalEvidenceQuestion(
  guessedRole: string,
  matchedSkill?: { role: string; officialTitle: string; domain: string; specialty: string }
): SanitizedClarificationQuestionServer {
  const repo = getSmartDossierRepository();
  const policy = repo.getPolicy();
  const playbook = policy.clarificationPlaybook || DEFAULT_SMART_CLARIFICATION_PLAYBOOK;
  const canonicalRole = normalizeRoleNameCanonical(guessedRole || 'آفرینشگر');
  const template = getRoleReportTemplate(policy, canonicalRole);
  const matchedRule = resolveCertaintyQuestionRule(policy, {
    role: matchedSkill?.role || canonicalRole,
    domain: matchedSkill?.domain,
    skill: matchedSkill?.officialTitle,
  });

  const reasonText =
    matchedRule?.evidencePrompt?.trim() ||
    playbook.defaultEvidencePrompt?.trim() ||
    'با دریافت لینک محیط فعالیت، همیار هوشمند به‌طور خودکار پلتفرم، تعداد مخاطبان، نرخ انتشار و بازه زمانی فعالیت شما را بررسی و استخراج می‌کند.';

  return {
    id: 'clarify-optional-evidence',
    question: 'اگر لینک کانال، صفحه، سایت یا نمونه اثر دارید همین‌جا وارد کنید',
    reason: reasonText,
    targetField: 'format',
    itemType: 'general',
    requiredReportTitle: template.mainReportTitle,
    requiredDocuments: template.requiredDocuments.slice(0, 3),
    privacyNotice: policy.privacyNoticeText,
    allowEvidenceInput: true,
    multiSelect: false,
    options: [
      {
        id: 'opt-ev-now',
        label: 'بله، لینک محیط یا فایل نمونه را همین‌جا اضافه می‌کنم',
        hint: 'لینک ایتا، بله، روبیکا، تلگرام، اینستاگرام، سایت یا فایل نمونه اثر',
        claimAction: 'confirm_claim',
      },
      {
        id: 'opt-ev-later',
        label: 'فعالیتم حضوری / میدانی است یا فعلاً لینک آنلاین ندارم',
        hint: 'ادامه بدون لینک (در صورت نیاز بعداً از میزکار قابل افزودن است)',
        claimAction: 'clarify',
      },
    ],
  };
}


export function createAiActivityRouter(
  db: EshraghCoreDatabase = getCoreDatabase(),
  customDossierRepo?: SmartDossierRepository,
  options?: {
    aiRateLimitMax?: number;
    aiRateLimitWindowMs?: number;
    crawlerRateLimitMax?: number;
    crawlerRateLimitWindowMs?: number;
  }
): express.Router {
  const router = express.Router();
  const dossierRepo = customDossierRepo || getSmartDossierRepository();
  const requireUser = requireAccess('authenticated_user', () => db);

  const aiRateLimit = createSlidingWindowRateLimiter({
    bucketName: 'ai-activity',
    windowMs: options?.aiRateLimitWindowMs ?? 5 * 60 * 1000,
    maxRequests: options?.aiRateLimitMax ?? 25,
    messageFa: 'تعداد درخواست‌های تحلیل هوشمند شما بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
    keyGenerator: (req) => {
      const caller = resolveCallerIdentity(req, db);
      return `ai:${caller.phone || req.ip || 'anon'}`;
    },
  });

  const crawlerRateLimit = createSlidingWindowRateLimiter({
    bucketName: 'crawler-verify',
    windowMs: options?.crawlerRateLimitWindowMs ?? 5 * 60 * 1000,
    maxRequests: options?.crawlerRateLimitMax ?? 30,
    messageFa: 'تعداد درخواست‌های استعلام لینک یا احراز مالکیت بیش از حد مجاز است. لطفاً کمی صبر کنید.',
    keyGenerator: (req) => {
      const caller = resolveCallerIdentity(req, db);
      return `crawler:${caller.phone || req.ip || 'anon'}`;
    },
  });

  router.post('/activity/analyze-links', requireUser, aiRateLimit, async (req, res) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const { links, description, attachments, clarificationAnswers, qaSessionId, provider, modelId } = req.body as {
        links?: unknown;
        description?: unknown;
        attachments?: unknown;
        clarificationAnswers?: unknown;
        qaSessionId?: unknown;
        provider?: 'auto' | 'ismc_qwen38' | 'gemini' | 'gapgpt';
        modelId?: string;
      };

      // Server-side validation of Pass-2 clarification answers against issued QA session & 301 catalog
      if (Array.isArray(clarificationAnswers) && clarificationAnswers.length > 0) {
        const sid = typeof qaSessionId === 'string' ? qaSessionId.trim() : '';
        if (!sid) {
          sendError(
            res,
            400,
            'INVALID_QA_SESSION',
            'شناسه نشست پرسش و پاسخ (qaSessionId) برای ارسال پاسخ‌های مرحله دوم الزامی است.'
          );
          return;
        }
        const normalizedAnswers = clarificationAnswers
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
          .map((a) => ({
            questionId: String(a.questionId || '').trim(),
            selectedOptionId: typeof a.selectedOptionId === 'string' ? a.selectedOptionId.trim() : undefined,
            selectedLabel: typeof a.selectedLabel === 'string' ? a.selectedLabel.trim() : undefined,
            itemName: typeof a.itemName === 'string' ? a.itemName.trim() : undefined,
            claimAction: typeof a.claimAction === 'string' ? a.claimAction.trim() : undefined,
          }));
        const validation = dossierRepo.validateQaAnswers(sid, caller.phone || '', normalizedAnswers);
        if (!validation.ok) {
          sendError(res, 400, 'INVALID_QA_ANSWER', validation.error);
          return;
        }
      }

      const requestedProvider = provider || 'auto';
      const preferredModelId = typeof modelId === 'string' && modelId.trim() ? modelId.trim() : undefined;
      const activeManagedModels = getAiModelsRepository().getActiveModels(preferredModelId);
      const geminiClient = getAiClient();

      const useManagedAi =
        requestedProvider !== 'gemini' && activeManagedModels.length > 0;

      // Resilient mode: if no external AI model is configured, we proceed to crawl
      // and execute the built-in deterministic analysis & Q&A engine so activity registration never blocks.

      const rawLinks = Array.isArray(links) ? links : [];
      if (rawLinks.length > 10) {
        sendError(res, 400, 'VALIDATION_ERROR', 'حداکثر ۱۰ لینک در هر درخواست قابل بررسی است.');
        return;
      }

      const normalizedLinks: Array<{
        url: string;
        platform: string;
        platformLabel: string;
        handleOrDomain: string;
      }> = [];
      const seenUrls = new Set<string>();

      for (const rawLink of rawLinks) {
        if (typeof rawLink !== 'string' || !rawLink.trim()) continue;
        const safeUrl = normalizeSafeHttpUrlServer(rawLink);
        if (!safeUrl) {
          sendError(
            res,
            400,
            'VALIDATION_ERROR',
            `نشانی «${String(rawLink).slice(0, 60)}» نامعتبر یا غیرمجاز است. فقط لینک‌های عمومی http/https مجاز هستند.`
          );
          return;
        }
        if (!seenUrls.has(safeUrl)) {
          seenUrls.add(safeUrl);
          const meta = detectPlatformServer(safeUrl);
          normalizedLinks.push({ url: safeUrl, ...meta });
        }
      }

      // Sanitize media attachments (max 6) and grab first inline image (if provided) for multimodal AI vision
      const sanitizedAttachments: SanitizedAttachmentServer[] = [];
      let firstInlineImage: { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; data: string } | null =
        null;

      if (Array.isArray(attachments)) {
        for (const rawAtt of attachments.slice(0, 6)) {
          if (!rawAtt || typeof rawAtt !== 'object') continue;
          const rec = rawAtt as Record<string, unknown>;
          const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 120) : '';
          if (!name) continue;
          const rawCat = String(rec.category || 'other').trim();
          const category = (
            VALID_ATTACHMENT_CATEGORIES.has(rawCat) ? rawCat : 'other'
          ) as SanitizedAttachmentServer['category'];
          const mimeType =
            typeof rec.mimeType === 'string'
              ? rec.mimeType.trim().slice(0, 80)
              : 'application/octet-stream';
          const sizeKb =
            typeof rec.sizeKb === 'number' && Number.isFinite(rec.sizeKb) && rec.sizeKb >= 0
              ? Math.round(rec.sizeKb)
              : 0;

          sanitizedAttachments.push({
            id:
              typeof rec.id === 'string' && rec.id.trim()
                ? rec.id.trim().slice(0, 64)
                : `att-${sanitizedAttachments.length + 1}`,
            name,
            mimeType,
            category,
            sizeKb,
            durationLabel:
              typeof rec.durationLabel === 'string' && rec.durationLabel.trim()
                ? rec.durationLabel.trim().slice(0, 30)
                : undefined,
            dimensionsLabel:
              typeof rec.dimensionsLabel === 'string' && rec.dimensionsLabel.trim()
                ? rec.dimensionsLabel.trim().slice(0, 30)
                : undefined,
            textExcerpt:
              typeof rec.textExcerpt === 'string' && rec.textExcerpt.trim()
                ? rec.textExcerpt.trim().slice(0, 600)
                : undefined,
          });

          if (
            !firstInlineImage &&
            rec.inlineImage &&
            typeof rec.inlineImage === 'object'
          ) {
            const img = rec.inlineImage as { mimeType?: unknown; data?: unknown };
            const imgMime = String(img.mimeType || '').trim();
            const imgData =
              typeof img.data === 'string' ? img.data.replace(/^data:[^;]+;base64,/, '').trim() : '';
            if (
              ALLOWED_SCREENSHOT_MIMES.has(imgMime) &&
              imgData.length > 60 &&
              imgData.length <= 4_500_000
            ) {
              firstInlineImage = {
                mimeType: imgMime as 'image/png' | 'image/jpeg' | 'image/webp',
                data: imgData,
              };
            }
          }
        }
      }

      const cleanDescriptionInput =
        typeof description === 'string' ? description.trim().slice(0, 2500) : '';

      if (
        normalizedLinks.length === 0 &&
        sanitizedAttachments.length === 0 &&
        cleanDescriptionInput.length < 10
      ) {
        sendError(res, 400, 'VALIDATION_ERROR', 'لطفاً حداقل توضیح مختصری (۱۰ کاراکتر)، یک لینک معتبر یا یک فایل رسانه‌ای وارد کنید.');
        return;
      }

      // Sanitize interactive clarification answers (Pass 2)
      const sanitizedClarificationAnswers: Array<{
        questionId: string;
        question: string;
        targetField?: string;
        itemType?: 'role' | 'skill' | 'general';
        itemName?: string;
        itemDefinition?: string;
        claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
        selectedLabels: string[];
        evidenceNote?: string;
      }> = [];

      if (Array.isArray(clarificationAnswers)) {
        for (const rawAns of clarificationAnswers.slice(0, 8)) {
          if (!rawAns || typeof rawAns !== 'object') continue;
          const rec = rawAns as Record<string, unknown>;
          const selectedLabels = Array.isArray(rec.selectedLabels)
            ? rec.selectedLabels
                .map((l) => String(l || '').trim().slice(0, 140))
                .filter(Boolean)
                .slice(0, 6)
            : [];
          if (selectedLabels.length === 0) continue;
          const rawItemType = String(rec.itemType || 'general').trim();
          const rawClaimAction = String(rec.claimAction || '').trim();
          const evidenceNote =
            typeof rec.evidenceNote === 'string' && rec.evidenceNote.trim()
              ? rec.evidenceNote.trim().slice(0, 400)
              : undefined;
          sanitizedClarificationAnswers.push({
            questionId: String(rec.questionId || '').slice(0, 64),
            question: String(rec.question || '').slice(0, 220),
            targetField:
              typeof rec.targetField === 'string' ? rec.targetField.slice(0, 40) : undefined,
            itemType:
              rawItemType === 'role' || rawItemType === 'skill' ? rawItemType : 'general',
            itemName:
              typeof rec.itemName === 'string' && rec.itemName.trim()
                ? rec.itemName.trim().slice(0, 90)
                : undefined,
            itemDefinition:
              typeof rec.itemDefinition === 'string' && rec.itemDefinition.trim()
                ? rec.itemDefinition.trim().slice(0, 260)
                : undefined,
            claimAction:
              rawClaimAction === 'confirm_claim' ||
              rawClaimAction === 'deny_claim' ||
              rawClaimAction === 'clarify'
                ? rawClaimAction
                : undefined,
            selectedLabels,
            evidenceNote,
          });
        }
      }

      const isClarificationFinalPass = sanitizedClarificationAnswers.length > 0;
      const cleanDescription =
        typeof description === 'string' ? description.trim().slice(0, 2500) : '';

      // Retrieve top official 301-catalog matches + live editable clarification playbook from SQLite
      let catalogCandidatesBlock = '';
      let activePlaybook = DEFAULT_SMART_CLARIFICATION_PLAYBOOK;
      try {
        const smartRepo = getSmartDossierRepository();
        const smartPolicy = smartRepo.getPolicy();
        activePlaybook = smartPolicy.clarificationPlaybook || DEFAULT_SMART_CLARIFICATION_PLAYBOOK;
        const smartCatalog = smartRepo.listCatalog();
        const topCatalogHits = searchSmartSkillCatalog(
          cleanDescription,
          smartCatalog,
          smartPolicy,
          8
        );
        if (topCatalogHits.length > 0) {
          catalogCandidatesBlock = topCatalogHits
            .map(
              (h, idx) =>
                `${idx + 1}. [${h.entry.id}] نقش: ${h.entry.role} ← حوزه: ${h.entry.domain} ← تخصص: ${h.entry.specialty} ← مهارت رسمی: ${h.entry.officialTitle}`
            )
            .join('\n');
        }
      } catch {
        // fallback gracefully if catalog unavailable
      }

      const roleDefinitionsGuide = Object.entries(ESHRAGH_ROLE_DEFINITIONS)
        .map(([name, def]) => `- ${name}: ${def}`)
        .join('\n');

      const editablePass1Prompt =
        (activePlaybook.systemPromptPass1 || '').trim() ||
        DEFAULT_SMART_CLARIFICATION_PLAYBOOK.systemPromptPass1 ||
        '';
      const editablePass2Prompt =
        (activePlaybook.systemPromptPass2 || '').trim() ||
        DEFAULT_SMART_CLARIFICATION_PLAYBOOK.systemPromptPass2 ||
        '';

      const systemInstruction = `${editablePass1Prompt}

  وظیفه شما بررسی لینک‌ها، داده‌های استخراج‌شده توسط کرالر عمومی، توضیحات کاربر و فایل‌های رسانه‌ای پیوست‌شده است تا تا حد ممکن فیلدهای کارت استاندارد فعالیت را پیشنهاد دهید و هر موردی را که قابل تشخیص نبود، در پرسش‌های تعاملی گزینه‌ای از کاربر بپرسید.

  فیلدهای کارت استاندارد فعالیت (هر کدام از شواهد قابل تشخیص بود پیشنهاد دهید و اگر نبود خالی یا در پرسش تعاملی بگذارید):
  1. title: عنوان دقیق و کوتاه فعالیت (کاملاً فارسی)
  2. summary: توضیحات روان و خلاصه فعالیت (فقط بر اساس شواهد واقعی؛ بدون حدس سابقه)
  3. detectedSkills و outputs: مهارت‌ها (فقط عنوان رسمی فارسی کاتالوگ ۳۰۱ بدون کد SK-xxx) و قالب/خروجی‌های رسانه‌ای به فارسی (مثل ویدئو کوتاه، پادکست، فایل صوتی، پوستر، کانال خبری، وبلاگ)
  4. audiences: مخاطبان هدف از میان مقادیر مجاز
  5. environments: لینک‌ها و عناوین محیط‌های فعالیت
  6. participationTypes: نوع مشارکت (فردی یا گروهی و...)
  7. startDate و endDate: تاریخ شروع و پایان فعالیت (مثلاً «۱۴۰۱/۰۵» یا «بهار ۱۴۰۲» و در صورت تداوم «ادامه دارد»؛ اگر از متن یا لینک قابل استخراج نیست، هرگز تاریخ یا سابقه جعلی نسازید و مقدار "" برگردانید).

  تعاریف نقش‌های پیشنهادی اشراق:
  ${roleDefinitionsGuide}

  نکته بسیار مهم در لحن:
  - در تمام متن‌های خروجی (aiReasoning، summary، question، reason، experienceBasis، participationBasis) از ادبیات «پیشنهاد همیار هوشمند» استفاده کنید؛ هرگز ننویسید «لینک یا مالکیت تأیید شد» (کرالر فقط عمومی بودن لینک و آمار آن را می‌خواند و احراز مالکیت در میزکار انجام می‌شود).

  قوانین ارزیابی داخلی نقش و مهارت (roleSkillVerdicts) و پرسش‌های تعاملی:
  ۱. برای هر نقش و مهارت کلیدی، در آرایه roleSkillVerdicts یک شیء بسازید با کلیدهای:
     { id, itemType ("role" | "skill"), name, definition (تعریف دقیق به فارسی), confidencePercent (۰ تا ۱۰۰), status, reasoning, requiredDocumentHint }.
  ۲. آستانه اطمینان مستقیم ۹۰ درصد است:
     - اگر بر اساس شواهد، confidencePercent >= 90 است => status: "confirmed_ai".
     - اگر در مرحله اول درباره کار واقعی کاربر ابهام وجود داشت => در clarificationQuestions پرسش گزینه‌ای کوتاه و رفتاری بسازید.
  ${
    isClarificationFinalPass
      ? `۳. قانون مرحله نهایی پس از پاسخ کاربر (قابل ویرایش از تنظیمات اساسی):
${editablePass2Prompt}
     - پاسخ‌های کاربر را در تمام فیلدهای کارت (از جمله audiences، participationTypes، outputs، startDate، endDate، detectedRoles و detectedSkills) اعمال کنید.
     - اگر پاسخ کاربر و شواهد اطمینان را به ۹۰ یا بالاتر رساند => status: "confirmed_ai" و confidencePercent >= 90.
     - اگر کاربر موردی را تأیید کرد ولی شاهد مستقلی در لینک نبود => status: "user_claimed_needs_docs".
     - اگر کاربر رد کرد => status: "rejected_ai" و آن را از detectedRoles حذف کنید.
     - در این مرحله needsClarification باید false و clarificationQuestions آرایه خالی [] باشد.`
      : `۳. قانون طلایی مرحله اول (تبدیل حدس به یقین — قابل ویرایش از تنظیمات اساسی):
${activePlaybook.processPromptRules}
     - حداکثر تعداد پرسش‌های مرحله اول: ${Math.max(1, Math.min(4, activePlaybook.maxQuestions || 2))} سؤال.
     - پارامترهای فعال مؤلفه‌های پیش‌نمایش کارت (تنظیم‌شده توسط مدیر کل):
${(activePlaybook.cardPreviewParameters && activePlaybook.cardPreviewParameters.length > 0
  ? activePlaybook.cardPreviewParameters
  : DEFAULT_CARD_PREVIEW_PARAMETERS
)
  .filter((p) => p.enabled)
  .map(
    (p) =>
      `       • ${p.label} [${p.requiredForPreview ? 'الزامی' : 'اختیاری'} | روش: ${p.extractionMode} | حداقل اطمینان: ${p.minConfidencePercent}%]: ${p.aiExtractionHint}`
  )
  .join('\n')}`
  }
  ۴. استخراج دموگرافی و آمار:
     - بر اساس داده‌های کرالر و متن، demographicInsights ({ primaryAudience, ageRange, geographyScope, genderBalance, activityPulseLabel, summaryNote }) را برگردانید.
     - برای environmentMetrics فقط اعداد واقعی استخراج‌شده از کرالر یا متن را ثبت کنید.
  ۵. دسته‌های مجاز categories: media_content, social_media_mgmt, religious_propagation, teaching_training, religious_research, art_production, film_documentary, graphic_design, programming_tech, cultural_mgmt, social_organizational, executive_support, group_activity, other_activity.
  ۶. سابقه مجاز experience: under_1, 1_to_3, 3_to_5, 5_to_10, over_10 یا "". مشارکت مجاز participationTypes: individual, group_member, group_leader, independent, project_based, volunteer. مخاطبان مجاز audiences: children_teens, youth, family, general_public, seminary_scholars, cultural_media_activists, managers_officials, other_groups.
  ۷. تمام متن‌ها باید فارسی رسمی، روان و با رعایت نیم‌فاصله باشد.`;

      // Crawl public channel previews & extract structured metrics automatically
      const crawledResults = await Promise.all(
        normalizedLinks.slice(0, 5).map(async (item) => {
          const crawled = await crawlPublicChannelServer(item.url);
          return { url: item.url, ...crawled };
        })
      );
      const crawlerTitleMap = new Map<string, string>();
      const crawlerMetricsMap = new Map<
        string,
        NonNullable<CrawledChannelData['extractedMetrics']>
      >();
      const fetchedPreviews: string[] = [];

      for (const c of crawledResults) {
        if (c.extractedTitle) crawlerTitleMap.set(c.url, c.extractedTitle);
        if (c.extractedMetrics) crawlerMetricsMap.set(c.url, c.extractedMetrics);
        if (c.snippet) {
          fetchedPreviews.push(`--- اطلاعات عمومی کرالر برای لینک ${c.url} ---\n${c.snippet}`);
        }
      }
      const livePreviewBlock = fetchedPreviews.join('\n\n');

      const linksListText =
        normalizedLinks.length > 0
          ? normalizedLinks
              .map(
                (item, idx) =>
                  `${idx + 1}. ${item.url} (پلتفرم: ${item.platformLabel} | شناسه/دامنه: ${item.handleOrDomain})`
              )
              .join('\n')
          : 'لینکی وارد نشده است (تشخیص بر اساس فایل‌های رسانه‌ای پیوست و توضیحات).';

      const attachmentsBlock =
        sanitizedAttachments.length > 0
          ? sanitizedAttachments
              .map((att, idx) => {
                const catLabel =
                  att.category === 'image'
                    ? 'تصویر'
                    : att.category === 'video'
                    ? 'ویدئو'
                    : att.category === 'audio'
                    ? 'صوت/پادکست'
                    : att.category === 'document'
                    ? 'سند/پاورپوینت/PDF'
                    : 'فایل رسانه‌ای';
                const metaParts = [
                  `نوع: ${catLabel}`,
                  `فرمت: ${att.mimeType}`,
                  att.sizeKb > 0 ? `حجم: ${att.sizeKb} کیلوبایت` : '',
                  att.dimensionsLabel ? `ابعاد: ${att.dimensionsLabel}` : '',
                  att.durationLabel ? `مدت: ${att.durationLabel}` : '',
                ].filter(Boolean);
                return `${idx + 1}. نام فایل: «${att.name}» (${metaParts.join(' | ')})${
                  att.textExcerpt ? `\n   گزیده متن: ${att.textExcerpt}` : ''
                }`;
              })
              .join('\n')
          : 'فایل رسانه‌ای پیوست نشده است.';

      const clarificationBlock = isClarificationFinalPass
        ? `\nپاسخ‌های انتخابی کاربر به پرسش‌های رفع ابهام (حتماً در تصمیم قطعی roleSkillVerdicts لحاظ شود):\n${sanitizedClarificationAnswers
            .map(
              (ans, idx) =>
                `${idx + 1}. پرسش: ${ans.question}${
                  ans.itemName ? ` [مورد: ${ans.itemType || 'general'} «${ans.itemName}»]` : ''
                }${ans.claimAction ? ` [اقدام کاربر: ${ans.claimAction}]` : ''}\n   انتخاب کاربر: ${ans.selectedLabels.join(' ، ')}${
                  ans.evidenceNote ? `\n   توضیح/لینک شاهد کاربر: ${ans.evidenceNote}` : ''
                }`
            )
            .join('\n')}\n`
        : '';

      const userPrompt = `لینک‌های فعالیت کاربر:\n${linksListText}\n\n${
        livePreviewBlock
          ? `محتوای عمومی و آمار استخراج‌شده توسط کرالر از صفحات کانال‌ها:\n${livePreviewBlock}\n\n`
          : ''
      }فایل‌های رسانه‌ای پیوست‌شده توسط کاربر:\n${attachmentsBlock}\n\nتوضیحات اختیاری کاربر:\n${
        cleanDescription || 'توضیح اضافه‌ای وارد نشده است.'
      }${
        catalogCandidatesBlock
          ? `\n\nنزدیک‌ترین مهارت‌های رسمی کاتالوگ ۳۰۱ مهارت (حتماً detectedRole، detectedSpecialty، detectedTendency، detectedSkills و roleSkillVerdicts را از همین عناوین رسمی انتخاب کن و مهارت ساختگی نساز):\n${catalogCandidatesBlock}`
          : ''
      }\n${clarificationBlock}
  لطفاً تمام شواهد بالا را تحلیل کن و خروجی را دقیقاً به صورت یک شیء JSON معتبر با کلیدهای زیر برگردان:
  title, summary, roleHint, detectedRole, detectedRoles, detectedSpecialty, detectedTendency, detectedSkills, contentTopics, startDate (string یا "" اگر نامشخص است), endDate (string مثل "ادامه دارد" یا تاریخ یا "" اگر نامشخص است), roleSkillVerdicts (آرایه‌ای از {id, itemType: "role"|"skill", name, definition, confidencePercent: 0..100, status: "confirmed_ai"|"uncertain"|"user_claimed_needs_docs"|"rejected_ai", reasoning, requiredDocumentHint}), demographicInsights ({primaryAudience, ageRange, geographyScope, genderBalance, activityPulseLabel, summaryNote}), categories, experience, experienceBasis, participationTypes, participationBasis, audiences, outputs, channelMetrics ({membersCount, avgViewsLast30Posts, avgPostsLastWeek, metricsNote}), environmentTitles (آرایه‌ای از {url, title}), environmentMetrics (آرایه‌ای از {url, membersCount, avgViewsLast30Posts, avgPostsLastWeek, metricsNote}), needsClarification (boolean), ambiguitySummary (string), clarificationQuestions (آرایه‌ای از {id, question, reason, targetField, itemType: "role"|"skill"|"general", itemName, itemDefinition, currentConfidencePercent, multiSelect, options: [{id, label, hint, claimAction: "confirm_claim"|"deny_claim"|"clarify"}]}), aiConfidencePercent (عدد ۰ تا ۱۰۰), aiConfidence ("high"|"medium"|"low"), aiReasoning.`;

      let parsed: Record<string, unknown> | null = null;
      let urlContextUsed = Boolean(livePreviewBlock);
      let usedModelName = activeManagedModels[0]?.modelId || 'gapgpt';
      let groundingSources: Array<{ title: string; url: string }> = [];

      if (useManagedAi) {
        const compactRolesGuide =
          'آفرینشگر (تولید اثر)، توزیعگر (انتشار/کانال)، متفکر رسانه (تحلیل/راهبرد)، پیشران (مدیریت/تیم)، تعاملگر (گفت‌وگو/مخاطب)، سفیر (شبکه‌سازی)، مرجع پاسخ (پاسخ شبهات)، فناور (فنی/دیجیتال)';

        const compactPreviews = fetchedPreviews
          .map((p) => p.replace(/\s+/g, ' ').trim().slice(0, 260))
          .join('\n')
          .slice(0, 700);

        const compactAttachments =
          sanitizedAttachments.length > 0
            ? sanitizedAttachments
                .map((att, idx) => {
                  const excerpt = att.textExcerpt
                    ? ` (${att.textExcerpt.replace(/\s+/g, ' ').trim().slice(0, 100)})`
                    : '';
                  return `${idx + 1}. ${att.name} [${att.category}]${excerpt}`;
                })
                .join('؛ ')
                .slice(0, 350)
            : 'ندارد';

        const compactDescription = (cleanDescription || 'ندارد').slice(0, 700);

        const compactClarification = isClarificationFinalPass
          ? `\nپاسخ‌های کاربر:\n${sanitizedClarificationAnswers
              .map(
                (ans, idx) =>
                  `${idx + 1}. ${ans.question.slice(0, 100)} => ${ans.selectedLabels.join('، ')}${ans.evidenceNote ? ` | شاهد: ${ans.evidenceNote.slice(0, 120)}` : ''}${ans.claimAction ? ` [${ans.claimAction}]` : ''}`
              )
              .join('\n')
              .slice(0, 600)}`
          : '';

        const ismcSystemInstruction = `شما «همیار هوشمند کاربر» سامانه «اشراق» برای پیشنهاد «کارت استاندارد فعالیت» هستید. فقط یک شیء JSON فشرده و تک‌خطی (بدون فاصله/خط‌جدید اضافه و بدون متن اضافه) برگردانید.
  نقش‌ها: ${compactRolesGuide}.
  قوانین:
  - تمام مقادیر متنی بسیار کوتاه (حداکثر ۱ جمله) و فارسی روان با نیم‌فاصله باشد.
  - لحن فقط پیشنهادی باشد (بدون اشاره به احراز هویت/مالکیت).
  - مهارت‌ها را فقط از فهرست «نزدیک‌ترین مهارت‌های کاتالوگ ۳۰۱» انتخاب کنید و هرگز مهارت ساختگی خارج از کاتالوگ نسازید.
  - تاریخ شروع/پایان (startDate, endDate) را فقط در صورت وجود در متن/لینک بنویسید، وگرنه "".
  - roleSkillVerdicts حداکثر ۲ مورد کلیدی؛ اگر اطمینان >= 90 بود status="confirmed_ai".
  - اگر عدد واقعی آمار نیست، environmentMetrics=[] بگذارید.
  - ${
          isClarificationFinalPass
            ? 'مرحله نهایی: پاسخ کاربر را اعمال کنید؛ در تأیید کاربر بدون شاهد مستقل status="user_claimed_needs_docs" و در رد status="rejected_ai"؛ needsClarification=false و clarificationQuestions=[].'
            : 'مرحله اول: هرگز از کاربر نپرسید «نقش شما چیست؟»، «آیا نقش/مهارت X را دارید؟»، «در کدام پلتفرم منتشر می‌کنید؟» یا «سابقه چقدر است؟». خودتان از متن کاربر حدس بزنید و فقط ۱ سؤال کوتاه و روزمره درباره «کار واقعی و خروجی ملموس کاربر» بپرسید تا حدس به یقین تبدیل شود.'
        }
  - مقادیر مجاز: categories=[media_content,social_media_mgmt,religious_propagation,teaching_training,religious_research,art_production,film_documentary,graphic_design,programming_tech,cultural_mgmt,social_organizational,executive_support,group_activity,other_activity]; experience=[under_1,1_to_3,3_to_5,5_to_10,over_10,""]; participationTypes=[individual,group_member,group_leader,independent,project_based,volunteer]; audiences=[children_teens,youth,family,general_public,seminary_scholars,cultural_media_activists,managers_officials,other_groups].`;

        const compactCatalogBlock = catalogCandidatesBlock
          ? `\nنزدیک‌ترین مهارت‌های کاتالوگ ۳۰۱ (فقط از همین عناوین رسمی انتخاب کن):\n${catalogCandidatesBlock.slice(0, 750)}`
          : '';

        const ismcUserPrompt = `لینک‌ها:\n${linksListText.slice(0, 500)}
  ${compactPreviews ? `پیش‌نمایش کرالر:\n${compactPreviews}\n` : ''}پیوست‌ها: ${compactAttachments}${compactCatalogBlock}
  توضیحات: ${compactDescription}${compactClarification}
  خروجی JSON فشرده تک‌خطی با کلیدهای دقیق:
  title, summary, roleHint, detectedRole, detectedRoles, detectedSpecialty, detectedTendency, detectedSkills, contentTopics, startDate, endDate, roleSkillVerdicts ([{id,itemType,name,definition,confidencePercent,status,reasoning,requiredDocumentHint}]), demographicInsights ({primaryAudience,ageRange,geographyScope,genderBalance,activityPulseLabel,summaryNote}), categories, experience, experienceBasis, participationTypes, participationBasis, audiences, outputs, channelMetrics ({membersCount,avgViewsLast30Posts,avgPostsLastWeek,metricsNote}), environmentTitles ([{url,title}]), environmentMetrics ([{url,membersCount,avgViewsLast30Posts,avgPostsLastWeek,metricsNote}]), needsClarification, ambiguitySummary, clarificationQuestions ([{id,question,reason,targetField,itemType,itemName,itemDefinition,currentConfidencePercent,multiSelect,options:[{id,label,hint,claimAction}]}]), aiConfidencePercent, aiConfidence, aiReasoning.`;

        try {
          const aiResult = await callActiveAiChatJson({
            systemInstruction: `${systemInstruction}\nخروجی باید صرفاً یک شیء JSON معتبر بدون توضیح اضافه باشد.`,
            userPrompt,
            compactSystemInstruction: ismcSystemInstruction,
            compactUserPrompt: ismcUserPrompt,
            screenshot: firstInlineImage,
            preferredModelId,
            maxTokens: 2500,
            compactMaxTokens: 1500,
          });
          parsed = aiResult.parsed;
          usedModelName = aiResult.modelId;
        } catch (managedErr) {
          console.warn(
            '[API /api/activity/analyze-links] External AI unavailable, switching to deterministic system engine:',
            managedErr instanceof Error ? managedErr.message : managedErr
          );
        }
      } else if (geminiClient) {
        usedModelName = 'gemini-4-hydrogen';
        const geminiContents:
          | string
          | Array<
              | { text: string }
              | { inlineData: { mimeType: string; data: string } }
            > = firstInlineImage
          ? [
              { text: userPrompt },
              {
                inlineData: {
                  mimeType: firstInlineImage.mimeType,
                  data: firstInlineImage.data,
                },
              },
            ]
          : userPrompt;

        try {
          const ctxResponse = await callWithTransientRetry(
            () =>
              geminiClient.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: geminiContents,
                config: {
                  systemInstruction,
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                  tools:
                    normalizedLinks.length > 0
                      ? [{ urlContext: {} }, { googleSearch: {} }]
                      : undefined,
                },
              }),
            1
          );
          groundingSources = extractGroundingSourcesServer(ctxResponse);
          const maybeJson = extractJsonObject(ctxResponse.text ?? '');
          if (
            maybeJson &&
            typeof maybeJson.title === 'string' &&
            typeof maybeJson.summary === 'string' &&
            typeof maybeJson.detectedRole === 'string'
          ) {
            parsed = maybeJson;
            urlContextUsed = normalizedLinks.length > 0;
          }
        } catch (urlCtxErr) {
          console.warn('[API /api/activity/analyze-links] Gemini first pass fallback:', urlCtxErr);
        }

        if (!parsed) {
          try {
            const structuredResponse = await callWithTransientRetry(
              () =>
                geminiClient.models.generateContent({
                  model: 'gemini-4-hydrogen',
                  contents: geminiContents,
                  config: {
                    systemInstruction: `${systemInstruction}\nخروجی را صرفاً در قالب یک شیء JSON معتبر بدون متن اضافه برگردان.`,
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                    responseMimeType: 'application/json',
                  },
                }),
              2
            );
            const rawText = (structuredResponse.text ?? '').trim();
            const maybeJson = extractJsonObject(rawText);
            if (maybeJson) {
              parsed = maybeJson;
            }
          } catch (geminiErr) {
            console.warn(
              '[API /api/activity/analyze-links] Gemini failed, switching to deterministic system engine:',
              geminiErr instanceof Error ? geminiErr.message : geminiErr
            );
          }
        }
      }

      if (!parsed) {
        usedModelName = 'system-rules-engine';
        parsed = buildDeterministicLinkAnalysis({
          normalizedLinks,
          sanitizedAttachments,
          cleanDescription,
          fetchedPreviews,
          crawlerTitleMap,
          crawlerMetricsMap,
          sanitizedClarificationAnswers,
          isClarificationFinalPass,
        });
      }

      if (!parsed) {
        throw new Error('پاسخ معتبری از سرویس تحلیل هوشمند دریافت نشد.');
      }

      const envTitleMap = new Map<string, string>();
      if (Array.isArray(parsed.environmentTitles)) {
        for (const entry of parsed.environmentTitles) {
          if (entry && typeof entry === 'object') {
            const rec = entry as { url?: unknown; title?: unknown };
            if (typeof rec.url === 'string' && typeof rec.title === 'string' && rec.title.trim()) {
              const norm = normalizeSafeHttpUrlServer(rec.url);
              if (norm) envTitleMap.set(norm, rec.title.trim().slice(0, 90));
            }
          }
        }
      }

      const sanitizedCategories = Array.isArray(parsed.categories)
        ? Array.from(
            new Set(
              parsed.categories
                .map((c) => String(c))
                .filter((c) => VALID_ACTIVITY_CATEGORIES.has(c))
            )
          ).slice(0, 4)
        : [];

      const sanitizedParticipation = Array.isArray(parsed.participationTypes)
        ? Array.from(
            new Set(
              parsed.participationTypes
                .map((p) => String(p))
                .filter((p) => VALID_PARTICIPATION.has(p))
            )
          ).slice(0, 3)
        : [];

      const sanitizedAudiences = Array.isArray(parsed.audiences)
        ? Array.from(
            new Set(
              parsed.audiences
                .map((a) => String(a))
                .filter((a) => VALID_AUDIENCES.has(a))
            )
          ).slice(0, 4)
        : [];

      const stripEnglishLeaks = activePlaybook.stripEnglishEnumLeaks !== false;
      const cleanDisplayText = (val: string) =>
        stripEnglishLeaks ? humanizePersianDisplayToken(val) : val.trim();

      const sanitizedOutputs = Array.isArray(parsed.outputs)
        ? Array.from(
            new Set(
              parsed.outputs
                .map((o) => cleanDisplayText(String(o || '')))
                .filter(Boolean)
            )
          ).slice(0, 5)
        : [];

      const sanitizedSkills = Array.isArray(parsed.detectedSkills)
        ? Array.from(
            new Set(
              parsed.detectedSkills
                .map((s) => cleanDisplayText(String(s || '')))
                .filter(Boolean)
            )
          ).slice(0, 6)
        : [];

      const sanitizedTopics = Array.isArray(parsed.contentTopics)
        ? Array.from(
            new Set(
              parsed.contentTopics
                .map((t) => cleanDisplayText(String(t || '')))
                .filter(Boolean)
            )
          ).slice(0, 6)
        : [];

      const sanitizedRolesList = Array.isArray(parsed.detectedRoles)
        ? Array.from(
            new Set(
              parsed.detectedRoles
                .map((r) => normalizeRoleNameCanonical(String(r || '').trim().slice(0, 60)))
                .filter(Boolean)
            )
          ).slice(0, 4)
        : [];

      // Anchor 4-level 301-catalog path deterministically when a strong catalog match exists
      let anchoredCatalogEntry:
        | { role: string; domain: string; specialty: string; tendency: string; officialTitle: string }
        | undefined;
      try {
        const smartRepo = getSmartDossierRepository();
        const anchorHits = searchSmartSkillCatalog(
          [cleanDescription, ...sanitizedSkills, String(parsed.detectedSpecialty || '')]
            .filter(Boolean)
            .join(' '),
          smartRepo.listCatalog(),
          smartRepo.getPolicy(),
          1
        );
        if (anchorHits[0] && anchorHits[0].rawScore >= 18) {
          anchoredCatalogEntry = anchorHits[0].entry;
        }
      } catch {
        // ignore
      }

      const primaryRoleRaw =
        typeof parsed.detectedRole === 'string' && parsed.detectedRole.trim()
          ? normalizeRoleNameCanonical(parsed.detectedRole.trim().slice(0, 60))
          : sanitizedRolesList[0] || anchoredCatalogEntry?.role || 'آفرینشگر';

      // Auto-include توزیعگر role when a live crawled channel/page exceeds configured distributor thresholds
      const crawlerMetricsList = Array.from(crawlerMetricsMap.values());
      const maxCrawledMembers = crawlerMetricsList.reduce(
        (max, m) => Math.max(max, Number(String(m.membersCount || '').replace(/[^\d]/g, '')) || 0),
        0
      );
      const maxCrawledWeeklyPosts = crawlerMetricsList.reduce(
        (max, m) => Math.max(max, Number(String(m.avgPostsLastWeek || '').replace(/[^\d]/g, '')) || 0),
        0
      );
      const minMembersForDist = activePlaybook.minChannelMembersForDistributorRole ?? 500;
      const minPostsForDist = activePlaybook.minWeeklyPostsForDistributorRole ?? 3;
      const shouldIncludeDistributor =
        normalizedLinks.some((l) => l.platform !== 'website') &&
        (maxCrawledMembers >= minMembersForDist || maxCrawledWeeklyPosts >= minPostsForDist);

      // Strict anti-inflation check for «مرجع پاسخگو» (never grant just because topic is religious)
      const explicitResponderEvidence =
        /پاسخ[\s\u200c]*به[\s\u200c]*شبه|پاسخ[\s\u200c]*گویی|پاسخگویی|استفتا|پرسش[\s\u200c]*و[\s\u200c]*پاسخ|احکام[\s\u200c]*شرعی|مشاوره[\s\u200c]*دینی|مناظره/.test(
          `${cleanDescription} ${livePreviewBlock} ${sanitizedClarificationAnswers
            .map((a) => `${a.selectedLabels.join(' ')} ${a.evidenceNote || ''}`)
            .join(' ')}`
        );

      const detectedRoles = Array.from(
        new Set(
          [
            primaryRoleRaw,
            ...sanitizedRolesList,
            ...(shouldIncludeDistributor ? ['توزیعگر'] : []),
          ]
            .map((r) => normalizeRoleNameCanonical(r))
            .filter((r) => r && (r !== 'مرجع پاسخگو' || explicitResponderEvidence))
        )
      ).slice(0, 3);
      const detectedRole = detectedRoles[0] || 'آفرینشگر';

      const rawSpecialtyClean = cleanDisplayText(String(parsed.detectedSpecialty || '').slice(0, 90));
      const rawTendencyClean = cleanDisplayText(String(parsed.detectedTendency || '').slice(0, 90));

      const detectedSpecialty = anchoredCatalogEntry
        ? `${anchoredCatalogEntry.domain} ← ${anchoredCatalogEntry.specialty}`
        : rawSpecialtyClean || sanitizedSkills[0] || 'تولید و مدیریت محتوای رسانه‌ای';

      const detectedTendency = anchoredCatalogEntry
        ? anchoredCatalogEntry.tendency || anchoredCatalogEntry.officialTitle
        : rawTendencyClean || sanitizedTopics[0] || '';

      const finalSkills =
        sanitizedSkills.length > 0
          ? sanitizedSkills
          : anchoredCatalogEntry
          ? [anchoredCatalogEntry.officialTitle]
          : ['تولید محتوای رسانه‌ای'];

      const rawExp = String(parsed.experience || '').trim();
      const hasExplicitDurationEvidence =
        /سال|ماه|سابقه|۱۴۰[۰-۹]|۱۳[89][0-9]|20[12][0-9]/.test(
          `${cleanDescription} ${livePreviewBlock} ${sanitizedClarificationAnswers.map((a) => a.selectedLabels.join(' ')).join(' ')}`
        );
      const sanitizedExp =
        VALID_EXPERIENCE.has(rawExp) &&
        (activePlaybook.forbidFabricatedExperience === false || hasExplicitDurationEvidence)
          ? rawExp
          : '';

      const rawConf = String(parsed.aiConfidence || '').trim();
      const rawConfPercent = Number(parsed.aiConfidencePercent);
      const baseConfPercent =
        Number.isFinite(rawConfPercent) && rawConfPercent >= 0 && rawConfPercent <= 100
          ? Math.round(rawConfPercent)
          : rawConf === 'high'
          ? 92
          : rawConf === 'low'
          ? 62
          : 76;

      // Parse AI roleSkillVerdicts and enforce deterministic >=90% certainty policy
      interface RawVerdictTemp {
        id: string;
        itemType: 'role' | 'skill';
        name: string;
        definition: string;
        confidencePercent: number;
        rawStatus: string;
        reasoning: string;
        requiredDocumentHint?: string;
      }

      const rawVerdicts: RawVerdictTemp[] = [];
      const seenVerdictKey = new Set<string>();

      if (Array.isArray(parsed.roleSkillVerdicts)) {
        for (const rv of parsed.roleSkillVerdicts.slice(0, 10)) {
          if (!rv || typeof rv !== 'object') continue;
          const rec = rv as Record<string, unknown>;
          const rawName = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
          if (!rawName) continue;
          const itemType: 'role' | 'skill' =
            String(rec.itemType || '').trim() === 'skill' ? 'skill' : 'role';
          const name =
            itemType === 'role'
              ? normalizeRoleNameCanonical(rawName)
              : cleanDisplayText(rawName);
          if (!name) continue;
          if (itemType === 'role' && name === 'مرجع پاسخگو' && !explicitResponderEvidence) {
            continue;
          }
          const key = `${itemType}:${name}`;
          if (seenVerdictKey.has(key)) continue;
          seenVerdictKey.add(key);

          const cNum = Number(rec.confidencePercent);
          let confidencePercent =
            Number.isFinite(cNum) && cNum >= 0 && cNum <= 100
              ? Math.round(cNum)
              : baseConfPercent;
          let rawStatus = String(rec.status || '').trim();
          let requiredDocumentHint =
            typeof rec.requiredDocumentHint === 'string' && rec.requiredDocumentHint.trim()
              ? rec.requiredDocumentHint.trim().slice(0, 220)
              : undefined;
          let reasoning =
            typeof rec.reasoning === 'string' && rec.reasoning.trim()
              ? rec.reasoning.trim().slice(0, 260)
              : confidencePercent >= 90
              ? 'شواهد موجود در لینک، پیوست‌ها و توضیحات این مورد را با اطمینان بالا نشان می‌دهد.'
              : 'برای احراز قطعی نیازمند بررسی مستندات در میزکار است.';

          // Anti-fraud / anti-inflation enforcement:
          // 1. توزیعگر: public link crawl NEVER proves ownership or adminship
          if (itemType === 'role' && name === 'توزیعگر') {
            confidencePercent = Math.min(confidencePercent, 85);
            rawStatus = 'user_claimed_needs_docs';
            requiredDocumentHint =
              'اگر مالک محیط هستید: درج موقت کد احراز در بیو یا اسکرین‌شات صفحه مالکیت کانال؛ اگر ادمین (غیرمالک) هستید: اسکرین‌شات لیست ادمین‌ها با دسترسی انتشار + پنل آمار/ارسال پست.';
            if (shouldIncludeDistributor) {
              reasoning = `شناسایی محیط فعال با ${maxCrawledMembers > 0 ? `${maxCrawledMembers.toLocaleString('fa-IR')} عضو` : ''}${maxCrawledMembers > 0 && maxCrawledWeeklyPosts > 0 ? ' و ' : ''}${maxCrawledWeeklyPosts > 0 ? `${maxCrawledWeeklyPosts} پست هفتگی` : ''}؛ احراز مالکیت یا ادمینی در میزکار الزامی است.`;
            }
          }

          // 2. آفرینشگر: public channel content alone does NOT prove originality (could be aggregation/republishing)
          if (itemType === 'role' && name === 'آفرینشگر' && sanitizedAttachments.length === 0) {
            confidencePercent = Math.min(confidencePercent, 84);
            rawStatus = 'user_claimed_needs_docs';
            requiredDocumentHint =
              'اثبات تولید اصیل (نه گردآوری و بازنشر صرف آثار دیگران): ارائه فایل خام/پروژه اصلی، نمونه صوت/ویدئو/اثر با نام یا صدای خود فرد، یا سند خلق اثر.';
          }

          const definition =
            typeof rec.definition === 'string' && rec.definition.trim()
              ? rec.definition.trim().slice(0, 260)
              : itemType === 'role'
              ? getRoleDefinitionServer(name)
              : `توانمندی عملی در «${name}» برای تولید، اجرا یا راهبری آثار رسانه‌ای در این فعالیت.`;

          rawVerdicts.push({
            id:
              typeof rec.id === 'string' && rec.id.trim()
                ? rec.id.trim().slice(0, 48)
                : `verdict-${rawVerdicts.length + 1}`,
            itemType,
            name,
            definition,
            confidencePercent,
            rawStatus,
            reasoning,
            requiredDocumentHint,
          });
        }
      }

      // Ensure every detectedRole & top skill has a verdict entry
      for (const rName of detectedRoles) {
        const key = `role:${rName}`;
        if (!seenVerdictKey.has(key)) {
          seenVerdictKey.add(key);
          rawVerdicts.push({
            id: `verdict-role-${rawVerdicts.length + 1}`,
            itemType: 'role',
            name: rName,
            definition: getRoleDefinitionServer(rName),
            confidencePercent: baseConfPercent,
            rawStatus: baseConfPercent >= 90 ? 'confirmed_ai' : 'uncertain',
            reasoning:
              baseConfPercent >= 90
                ? 'شواهد تحلیل‌شده توسط هوش مصنوعی این نقش را با اطمینان بالای ۹۰ درصد تأیید کرد.'
                : 'اطمینان اولیه زیر ۹۰ درصد است و باید با تعریف رسمی نقش از کاربر پرسیده شود.',
          });
        }
      }
      for (const sName of finalSkills.slice(0, 3)) {
        const key = `skill:${sName}`;
        if (!seenVerdictKey.has(key)) {
          seenVerdictKey.add(key);
          rawVerdicts.push({
            id: `verdict-skill-${rawVerdicts.length + 1}`,
            itemType: 'skill',
            name: sName,
            definition: `تسلط اجرایی و تولیدی در مهارت «${sName}» متناسب با فعالیت اعلام‌شده.`,
            confidencePercent: baseConfPercent,
            rawStatus: baseConfPercent >= 90 ? 'confirmed_ai' : 'uncertain',
            reasoning:
              baseConfPercent >= 90
                ? 'مهارت بر اساس محتوای لینک و پیوست‌ها با قطعیت بالای ۹۰ درصد تشخیص داده شد.'
                : 'برای قطعیت بالای ۹۰ درصد در این مهارت، تطبیق با تعریف و تأیید کاربر لازم است.',
          });
        }
      }

      // Map user's Pass-2 confirmation/denial decisions by item name
      const userClaimMap = new Map<
        string,
        { action: 'confirm_claim' | 'deny_claim' | 'clarify'; itemType: 'role' | 'skill'; definition?: string }
      >();
      for (const ans of sanitizedClarificationAnswers) {
        if (!ans.itemName) continue;
        let action: 'confirm_claim' | 'deny_claim' | 'clarify' = ans.claimAction || 'clarify';
        if (action === 'clarify') {
          const joined = ans.selectedLabels.join(' ');
          if (/^(?:بله|دارم|تأیید)/i.test(joined) || joined.includes('مستنداتش')) {
            action = 'confirm_claim';
          } else if (/^(?:خیر|ندارم|شامل من نمی‌شود)/i.test(joined) || joined.includes('عدم احراز')) {
            action = 'deny_claim';
          }
        }
        userClaimMap.set(ans.itemName.trim(), {
          action,
          itemType: ans.itemType === 'skill' ? 'skill' : 'role',
          definition: ans.itemDefinition,
        });
      }

      // Build definitive verdicts + identify Pass-1 uncertain items (<90%)
      const uncertainItemsPass1: RawVerdictTemp[] = [];
      const roleSkillVerdicts: SanitizedRoleSkillVerdictServer[] = [];

      for (const rv of rawVerdicts) {
        if (!isClarificationFinalPass) {
          if (rv.rawStatus === 'rejected_ai') {
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: rv.definition,
              confidencePercent: rv.confidencePercent,
              status: 'rejected_ai',
              reasoning: rv.reasoning,
            });
          } else if (rv.confidencePercent >= 90 && rv.rawStatus !== 'uncertain') {
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: rv.definition,
              confidencePercent: Math.max(90, rv.confidencePercent),
              status: 'confirmed_ai',
              reasoning: rv.reasoning,
            });
          } else {
            uncertainItemsPass1.push(rv);
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: rv.definition,
              confidencePercent: Math.min(89, rv.confidencePercent),
              status: 'user_claimed_needs_docs',
              reasoning: rv.reasoning,
              requiredDocumentHint:
                rv.requiredDocumentHint ||
                `ارائه نمونه‌کار، لینک مستند یا گواهی اجرایی مرتبط با ${
                  rv.itemType === 'role' ? 'نقش' : 'مهارت'
                } «${rv.name}» در داشبورد.`,
            });
          }
        } else {
          // Pass 2: MUST reach 100% definitive decision
          const claim = userClaimMap.get(rv.name);
          if (claim?.action === 'deny_claim' || rv.rawStatus === 'rejected_ai') {
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: rv.definition,
              confidencePercent: Math.min(35, rv.confidencePercent),
              status: 'rejected_ai',
              reasoning:
                claim?.action === 'deny_claim'
                  ? 'بر اساس پاسخ شما به تعریف رسمی و تحلیل هوش مصنوعی، این عنوان قابل احراز نیست.'
                  : rv.reasoning,
            });
          } else if (claim?.action === 'confirm_claim' && rv.confidencePercent < 90) {
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: claim.definition || rv.definition,
              confidencePercent: Math.min(88, Math.max(70, rv.confidencePercent)),
              status: 'user_claimed_needs_docs',
              reasoning:
                'شما مطابق تعریف رسمی این عنوان را تأیید کردید؛ برای تثبیت نهایی، ارسال مستندات در داشبورد فعال شد.',
              requiredDocumentHint:
                rv.requiredDocumentHint ||
                `لطفاً نمونه‌کار، فایل رسانه‌ای یا گواهی مرتبط با ${
                  rv.itemType === 'role' ? 'نقش' : 'مهارت'
                } «${rv.name}» را از بخش وضعیت احراز داشبورد ارسال کنید.`,
            });
          } else if (rv.rawStatus === 'user_claimed_needs_docs') {
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: rv.definition,
              confidencePercent: Math.min(89, Math.max(70, rv.confidencePercent)),
              status: 'user_claimed_needs_docs',
              reasoning: rv.reasoning,
              requiredDocumentHint:
                rv.requiredDocumentHint ||
                `ارسال مستندات پشتیبان برای احراز ${
                  rv.itemType === 'role' ? 'نقش' : 'مهارت'
                } «${rv.name}» در داشبورد کاربری.`,
            });
          } else {
            // Confirmed definitively by AI (>= 90%) after Q&A
            roleSkillVerdicts.push({
              id: rv.id,
              itemType: rv.itemType,
              name: rv.name,
              definition: rv.definition,
              confidencePercent: Math.max(92, rv.confidencePercent),
              status: 'confirmed_ai',
              reasoning:
                rv.reasoning ||
                'با جمع‌بندی شواهد و پاسخ‌های مرحله رفع ابهام، این عنوان با اطمینان بالای ۹۰ درصد قطعی شد.',
            });
          }
        }
      }

      // Ensure Pass-2 user-confirmed items not echoed back by LLM are still preserved as user_claimed_needs_docs
      if (isClarificationFinalPass) {
        for (const [itemName, claim] of userClaimMap.entries()) {
          const exists = roleSkillVerdicts.some((v) => v.name === itemName);
          if (!exists && claim.action === 'confirm_claim') {
            roleSkillVerdicts.push({
              id: `verdict-claim-${roleSkillVerdicts.length + 1}`,
              itemType: claim.itemType,
              name: itemName,
              definition:
                claim.definition ||
                (claim.itemType === 'role'
                  ? getRoleDefinitionServer(itemName)
                  : `مهارت تخصصی «${itemName}»`),
              confidencePercent: 78,
              status: 'user_claimed_needs_docs',
              reasoning:
                'این مورد با تعریف رسمی توسط شما تأیید شد و پیام ارسال مستندات آن در داشبورد نمایش داده می‌شود.',
              requiredDocumentHint: `ارسال نمونه‌کار یا مستندات مرتبط با ${
                claim.itemType === 'role' ? 'نقش' : 'مهارت'
              } «${itemName}» در داشبورد.`,
            });
          } else if (!exists && claim.action === 'deny_claim') {
            roleSkillVerdicts.push({
              id: `verdict-reject-${roleSkillVerdicts.length + 1}`,
              itemType: claim.itemType,
              name: itemName,
              definition:
                claim.definition ||
                (claim.itemType === 'role'
                  ? getRoleDefinitionServer(itemName)
                  : `مهارت تخصصی «${itemName}»`),
              confidencePercent: 15,
              status: 'rejected_ai',
              reasoning: 'مطابق پاسخ شما در مرحله رفع ابهام، این عنوان شامل فعالیت شما نبوده و احراز نشد.',
            });
          }
        }
      }

      // Filter final granted roles & skills so rejected_ai items are never granted
      const rejectedNames = new Set(
        roleSkillVerdicts.filter((v) => v.status === 'rejected_ai').map((v) => v.name)
      );
      const activeRoleVerdicts = roleSkillVerdicts.filter(
        (v) => v.itemType === 'role' && v.status !== 'rejected_ai'
      );
      const activeSkillVerdicts = roleSkillVerdicts.filter(
        (v) => v.itemType === 'skill' && v.status !== 'rejected_ai'
      );

      const finalDetectedRoles = Array.from(
        new Set(
          [
            ...activeRoleVerdicts.map((v) => normalizeRoleNameCanonical(v.name)),
            ...detectedRoles.map((r) => normalizeRoleNameCanonical(r)).filter((r) => !rejectedNames.has(r)),
          ].filter((r) => r && (r !== 'مرجع پاسخگو' || explicitResponderEvidence))
        )
      ).slice(0, 3);
      const finalPrimaryRole = finalDetectedRoles[0] || detectedRole;
      const finalGrantedSkills = Array.from(
        new Set([
          ...activeSkillVerdicts.map((v) => v.name),
          ...finalSkills.filter((s) => !rejectedNames.has(s)),
        ])
      ).slice(0, 6);

      // Sanitize choice-only clarification questions (ONLY on Pass 1 when uncertain items exist)
      // Golden Rule: NEVER ask the user "what is your role/catalog skill?" — ask 1-2 short behavioral
      // questions that turn the AI's hypothesis into certainty, plus 1 optional evidence prompt if no link/file was given.
      let sanitizedQuestions: SanitizedClarificationQuestionServer[] = [];
      let topCatalogMatchForBehavior:
        | { role: string; officialTitle: string; domain: string; specialty: string }
        | undefined;
      try {
        const smartRepo = getSmartDossierRepository();
        const hits = searchSmartSkillCatalog(
          [cleanDescription, ...finalGrantedSkills].filter(Boolean).join(' '),
          smartRepo.listCatalog(),
          smartRepo.getPolicy(),
          1
        );
        if (hits[0] && hits[0].rawScore >= 18) {
          topCatalogMatchForBehavior = hits[0].entry;
        }
      } catch {
        // ignore
      }

      const maxPlaybookQuestions = Math.max(1, Math.min(4, activePlaybook.maxQuestions || 2));

      if (!isClarificationFinalPass && Array.isArray(parsed.clarificationQuestions)) {
        for (const rawQ of parsed.clarificationQuestions.slice(0, 4)) {
          if (sanitizedQuestions.length >= maxPlaybookQuestions) break;
          if (!rawQ || typeof rawQ !== 'object') continue;
          const rec = rawQ as Record<string, unknown>;
          const qText = typeof rec.question === 'string' ? rec.question.trim().slice(0, 220) : '';
          if (!qText) continue;
          // Apply configurable playbook guardrails
          if (activePlaybook.forbidExperienceQuestions && /سابقه|مدت[\s\u200c]*زمان|چند سال/.test(qText)) {
            continue;
          }
          if (
            activePlaybook.forbidRoleNameQuestions &&
            /دارای نقش|نقش شما|نقش «|مطابق تعریف|مطابق کاتالوگ|آیا مهارت/.test(qText)
          ) {
            continue;
          }
          if (
            activePlaybook.preferLinkOverPlatformQuestion &&
            /کدام پلتفرم|کدام شبکه|کدام پیام|کدام محیط|پلتفرم منتشر/.test(qText)
          ) {
            continue;
          }
          const rawOpts = Array.isArray(rec.options) ? rec.options : [];
          const options = rawOpts
            .map((opt, oIdx) => {
              if (typeof opt === 'string' && opt.trim()) {
                return { id: `opt-${oIdx + 1}`, label: opt.trim().slice(0, 120) };
              }
              if (opt && typeof opt === 'object') {
                const oRec = opt as Record<string, unknown>;
                const label =
                  typeof oRec.label === 'string' ? oRec.label.trim().slice(0, 120) : '';
                if (!label) return null;
                const hint =
                  typeof oRec.hint === 'string' && oRec.hint.trim()
                    ? oRec.hint.trim().slice(0, 120)
                    : undefined;
                const rawAction = String(oRec.claimAction || '').trim();
                const claimAction =
                  rawAction === 'confirm_claim' ||
                  rawAction === 'deny_claim' ||
                  rawAction === 'clarify'
                    ? (rawAction as 'confirm_claim' | 'deny_claim' | 'clarify')
                    : undefined;
                return {
                  id:
                    typeof oRec.id === 'string' && oRec.id.trim()
                      ? oRec.id.trim().slice(0, 40)
                      : `opt-${oIdx + 1}`,
                  label,
                  hint,
                  claimAction,
                };
              }
              return null;
            })
            .filter(
              (
                o
              ): o is {
                id: string;
                label: string;
                hint?: string;
                claimAction?: 'confirm_claim' | 'deny_claim' | 'clarify';
              } => Boolean(o)
            )
            .slice(0, 4);

          if (options.length < 2) continue;

          const rawTarget = String(rec.targetField || 'format').trim();
          const qConf = Number(rec.currentConfidencePercent);

          sanitizedQuestions.push({
            id:
              typeof rec.id === 'string' && rec.id.trim()
                ? rec.id.trim().slice(0, 48)
                : `clarify-${sanitizedQuestions.length + 1}`,
            question: qText,
            reason:
              typeof rec.reason === 'string' && rec.reason.trim()
                ? rec.reason.trim().slice(0, 160)
                : 'پاسخ شما کمک می‌کند حدس همیار هوشمند دقیق و قطعی شود.',
            targetField: (
              VALID_CLARIFICATION_TARGETS.has(rawTarget) ? rawTarget : 'format'
            ) as SanitizedClarificationQuestionServer['targetField'],
            itemType: 'general',
            currentConfidencePercent:
              Number.isFinite(qConf) && qConf >= 0 && qConf < 100
                ? Math.round(qConf)
                : Math.min(88, baseConfPercent),
            multiSelect: Boolean(rec.multiSelect),
            options,
          });
        }
      }

      // Trigger clarification ONLY when Pass 1 has uncertain items (<90%) or explicit AI ambiguity
      const needsClarification =
        !isClarificationFinalPass &&
        (uncertainItemsPass1.length > 0 ||
          (Boolean(parsed.needsClarification) && sanitizedQuestions.length > 0) ||
          baseConfPercent < 90);

      // If clarification is needed and we don't yet have a concrete behavioral action question, add one from the editable playbook
      if (needsClarification && sanitizedQuestions.length === 0) {
        sanitizedQuestions.push(
          buildBehavioralDisambiguationQuestion(
            cleanDescription.slice(0, 45) || String(parsed.title || ''),
            topCatalogMatchForBehavior,
            finalPrimaryRole
          )
        );
      }

      // If no link AND no media file was provided yet, add ONE effortless optional link/evidence step
      if (
        needsClarification &&
        normalizedLinks.length === 0 &&
        sanitizedAttachments.length === 0 &&
        sanitizedQuestions.length < maxPlaybookQuestions + 1
      ) {
        sanitizedQuestions.push(
          buildOptionalEvidenceQuestion(
            topCatalogMatchForBehavior?.role || finalPrimaryRole,
            topCatalogMatchForBehavior
          )
        );
      }

      const ambiguitySummary = needsClarification
        ? 'برای تبدیل حدس همیار هوشمند به ثبت دقیق، فقط به پرسش‌های کوتاه زیر پاسخ دهید.'
        : '';

      // Merge crawler-extracted metrics (priority!) with AI-extracted metrics
      const rawMetrics =
        parsed.channelMetrics && typeof parsed.channelMetrics === 'object'
          ? (parsed.channelMetrics as Record<string, unknown>)
          : {};

      const firstCrawlerMetrics = Array.from(crawlerMetricsMap.values())[0];
      const membersCount =
        firstCrawlerMetrics?.membersCount || sanitizeNumericMetricServer(rawMetrics.membersCount);
      const avgViewsLast30Posts =
        firstCrawlerMetrics?.avgViewsLast30Posts ||
        sanitizeNumericMetricServer(rawMetrics.avgViewsLast30Posts);
      const avgPostsLastWeek =
        firstCrawlerMetrics?.avgPostsLastWeek ||
        sanitizeNumericMetricServer(rawMetrics.avgPostsLastWeek);
      const hasAnyMetric = Boolean(membersCount || avgViewsLast30Posts || avgPostsLastWeek);

      const metricsNote =
        firstCrawlerMetrics?.metricsNote ||
        (typeof rawMetrics.metricsNote === 'string' && rawMetrics.metricsNote.trim()
          ? rawMetrics.metricsNote.trim().slice(0, 260)
          : hasAnyMetric
          ? 'آمار به‌صورت خودکار توسط کرالر و هوش مصنوعی از داده‌های عمومی کانال تکمیل شد.'
          : 'همگام‌سازی خودکار کرالر برای این محیط فعال است و پس از دسترسی عمومی به‌روزرسانی می‌شود.');

      const envMetricsMap = new Map<
        string,
        {
          membersCount: string;
          avgViewsLast30Posts: string;
          avgPostsLastWeek: string;
          engagementRate?: string;
          activityPulse?: 'very_active' | 'active' | 'moderate' | 'low' | 'unknown';
          detectionSource: 'web_and_url' | 'description' | 'unavailable';
          sources?: Array<{ title: string; url: string }>;
          metricsNote: string;
        }
      >();

      if (Array.isArray(parsed.environmentMetrics)) {
        for (const entry of parsed.environmentMetrics) {
          if (!entry || typeof entry !== 'object') continue;
          const rec = entry as Record<string, unknown>;
          if (typeof rec.url !== 'string') continue;
          const norm = normalizeSafeHttpUrlServer(rec.url);
          if (!norm) continue;
          const crawlerM = crawlerMetricsMap.get(norm);
          const eMembers = crawlerM?.membersCount || sanitizeNumericMetricServer(rec.membersCount);
          const eViews =
            crawlerM?.avgViewsLast30Posts || sanitizeNumericMetricServer(rec.avgViewsLast30Posts);
          const ePosts =
            crawlerM?.avgPostsLastWeek || sanitizeNumericMetricServer(rec.avgPostsLastWeek);
          const eHasAny = Boolean(eMembers || eViews || ePosts);
          envMetricsMap.set(norm, {
            membersCount: eMembers,
            avgViewsLast30Posts: eViews,
            avgPostsLastWeek: ePosts,
            engagementRate: computeEngagementRateServer(eMembers, eViews),
            activityPulse:
              crawlerM?.activityPulse ||
              (ePosts ? inferActivityPulseFromWeeklyServer(Number(ePosts)) : 'unknown'),
            detectionSource: eHasAny
              ? urlContextUsed || Boolean(crawlerM)
                ? 'web_and_url'
                : 'description'
              : 'unavailable',
            sources: groundingSources.length > 0 ? groundingSources : undefined,
            metricsNote:
              crawlerM?.metricsNote ||
              (typeof rec.metricsNote === 'string' && rec.metricsNote.trim()
                ? rec.metricsNote.trim().slice(0, 260)
                : eHasAny
                ? 'به‌صورت خودکار توسط کرالر و تحلیلگر هوش مصنوعی استخراج شد.'
                : 'آمار عمومی این محیط در نوبت پایش خودکار کرالر قرار گرفت.'),
          });
        }
      }

      const socialLinksCount = normalizedLinks.filter((l) => l.platform !== 'website').length;

      const environments = normalizedLinks.map((item) => {
        const isSocialOrMessenger = item.platform !== 'website';
        const crawlerM = crawlerMetricsMap.get(item.url);
        const specificMetrics = envMetricsMap.get(item.url);

        let resolvedMetrics:
          | {
              membersCount: string;
              avgViewsLast30Posts: string;
              avgPostsLastWeek: string;
              engagementRate?: string;
              activityPulse?: 'very_active' | 'active' | 'moderate' | 'low' | 'unknown';
              detectionSource: 'web_and_url' | 'description' | 'unavailable';
              sources?: Array<{ title: string; url: string }>;
              metricsNote: string;
            }
          | undefined;

        if (isSocialOrMessenger) {
          if (specificMetrics) {
            resolvedMetrics = specificMetrics;
          } else if (crawlerM) {
            resolvedMetrics = {
              ...crawlerM,
              detectionSource: 'web_and_url',
              sources: groundingSources.length > 0 ? groundingSources : undefined,
            };
          } else if (socialLinksCount === 1 && hasAnyMetric) {
            resolvedMetrics = {
              membersCount,
              avgViewsLast30Posts,
              avgPostsLastWeek,
              engagementRate: computeEngagementRateServer(membersCount, avgViewsLast30Posts),
              activityPulse: avgPostsLastWeek
                ? inferActivityPulseFromWeeklyServer(Number(avgPostsLastWeek))
                : 'unknown',
              detectionSource: urlContextUsed ? 'web_and_url' : 'description',
              sources: groundingSources.length > 0 ? groundingSources : undefined,
              metricsNote,
            };
          } else {
            resolvedMetrics = {
              membersCount: '',
              avgViewsLast30Posts: '',
              avgPostsLastWeek: '',
              activityPulse: 'unknown',
              detectionSource: 'unavailable',
              metricsNote:
                'پایش خودکار آمار توسط کرالر و ربات‌های سامانه در حال تکمیل است.',
            };
          }
        }

        return {
          platform: item.platform,
          platformLabel: item.platformLabel,
          title:
            envTitleMap.get(item.url) ||
            crawlerTitleMap.get(item.url) ||
            `${item.platformLabel} (${item.handleOrDomain})`,
          url: item.url,
          handleOrDomain: item.handleOrDomain,
          metrics: resolvedMetrics,
        };
      });

      // Sanitize AI + crawler demographic insights
      const rawDemo =
        parsed.demographicInsights && typeof parsed.demographicInsights === 'object'
          ? (parsed.demographicInsights as Record<string, unknown>)
          : {};
      const audienceLabelMap: Record<string, string> = {
        children_teens: 'کودکان و نوجوانان',
        youth: 'جوانان و دانشجویان',
        family: 'خانواده‌ها و والدین',
        general_public: 'عموم مخاطبان فارسی‌زبان',
        seminary_scholars: 'طلاب، پژوهشگران و اساتید',
        cultural_media_activists: 'کنشگران فرهنگی و رسانه‌ای',
        managers_officials: 'مدیران و راهبران مجموعه‌ها',
        other_groups: 'مخاطبان تخصصی',
      };
      const fallbackAudienceStr =
        sanitizedAudiences.length > 0
          ? sanitizedAudiences.map((a) => audienceLabelMap[a] || a).join('، ')
          : 'عموم مخاطبان فارسی‌زبان و علاقه‌مندان معارف';

      const rawPrimaryAudClean =
        typeof rawDemo.primaryAudience === 'string'
          ? cleanDisplayText(rawDemo.primaryAudience.slice(0, 120))
          : '';
      const rawGeoClean =
        typeof rawDemo.geographyScope === 'string'
          ? cleanDisplayText(rawDemo.geographyScope.slice(0, 80))
          : '';

      const demographicInsights = {
        primaryAudience: rawPrimaryAudClean || fallbackAudienceStr,
        ageRange:
          typeof rawDemo.ageRange === 'string' && cleanDisplayText(rawDemo.ageRange)
            ? cleanDisplayText(rawDemo.ageRange).slice(0, 80)
            : sanitizedAudiences.includes('children_teens')
            ? '۱۲ تا ۱۸ سال'
            : sanitizedAudiences.includes('youth')
            ? '۱۸ تا ۳۵ سال'
            : '۱۸ تا ۴۵ سال',
        geographyScope: rawGeoClean || 'سراسر ایران',
        genderBalance:
          typeof rawDemo.genderBalance === 'string' && cleanDisplayText(rawDemo.genderBalance)
            ? cleanDisplayText(rawDemo.genderBalance).slice(0, 60)
            : 'ترکیبی (عمومی)',
        activityPulseLabel:
          typeof rawDemo.activityPulseLabel === 'string' && cleanDisplayText(rawDemo.activityPulseLabel)
            ? cleanDisplayText(rawDemo.activityPulseLabel).slice(0, 60)
            : avgPostsLastWeek
            ? `${avgPostsLastWeek} انتشار در هفته`
            : 'پایش خودکار فعال',
        extractionSource: (urlContextUsed || crawlerMetricsMap.size > 0
          ? 'crawler_and_ai'
          : 'ai_inferred') as 'crawler_and_ai' | 'ai_inferred',
        summaryNote:
          typeof rawDemo.summaryNote === 'string' && rawDemo.summaryNote.trim()
            ? rawDemo.summaryNote.trim().slice(0, 220)
            : 'شاخص‌های دموگرافی و آمار مخاطبان به‌صورت خودکار توسط کرالر و تحلیلگر هوشمند استخراج و تکمیل شد.',
      };

      // Build definitive AI-decided requirements (never user-toggled!)
      const initialRequirements = buildDefinitiveRequirementsServer(
        roleSkillVerdicts,
        normalizedLinks.length > 0,
        sanitizedAttachments.length > 0,
        hasAnyMetric || crawlerMetricsMap.size > 0
      );

      const confirmedVerdicts = roleSkillVerdicts.filter((v) => v.status === 'confirmed_ai');
      const finalConfidencePercent = isClarificationFinalPass
        ? confirmedVerdicts.length > 0
          ? Math.max(
              90,
              Math.round(
                confirmedVerdicts.reduce((s, v) => s + v.confidencePercent, 0) /
                  confirmedVerdicts.length
              )
            )
          : 92
        : baseConfPercent;

      const finalConfidenceBand: 'high' | 'medium' | 'low' =
        finalConfidencePercent >= 90
          ? 'high'
          : finalConfidencePercent >= 70
          ? 'medium'
          : 'low';

      const fallbackTitle =
        normalizedLinks.length > 0
          ? `فعالیت رسانه‌ای در ${normalizedLinks[0].platformLabel}`
          : `فعالیت ${finalPrimaryRole} (${detectedSpecialty})`;

      const fallbackSummary =
        cleanDescription ||
        (normalizedLinks.length > 0
          ? `فعالیت رسانه‌ای و محتوایی معرفی‌شده از طریق ${normalizedLinks
              .map((l) => l.platformLabel)
              .join(' و ')}.`
          : `فعالیت معرفی‌شده بر اساس ${sanitizedAttachments.length} فایل رسانه‌ای پیوست‌شده در حوزه ${detectedSpecialty}.`);

      const rawStartDate =
        typeof parsed.startDate === 'string' ? parsed.startDate.trim().slice(0, 40) : '';
      const rawEndDate =
        typeof parsed.endDate === 'string' ? parsed.endDate.trim().slice(0, 40) : '';

      // Constrain roles & skills strictly to official 301 catalog
      const officialCatalog = dossierRepo.listCatalog();
      const constrained = constrainRolesAndSkillsToCatalog(
        finalDetectedRoles,
        finalGrantedSkills,
        officialCatalog
      );
      const catalogSafeRoles =
        constrained.validRoles.length > 0 ? constrained.validRoles : [finalPrimaryRole];
      const catalogSafeSkills = constrained.validSkills.map((s) => s.userLabel || s.officialTitle);
      const primaryCatalogSkill = constrained.validSkills[0];

      // Build 28-field evidence & score breakdown (AI NEVER issues final approval or >=90% without independent evidence)
      const preReview = buildPreReviewEvidenceAndFields({
        title:
          typeof parsed.title === 'string' && parsed.title.trim()
            ? parsed.title.trim().slice(0, 100)
            : fallbackTitle,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 700)
            : fallbackSummary,
        userDescription: maskSensitivePii(String(description || '')).maskedText,
        roles: catalogSafeRoles,
        domain: primaryCatalogSkill?.domain || '',
        specialty: primaryCatalogSkill?.specialty || detectedSpecialty,
        tendency: primaryCatalogSkill?.tendency || detectedTendency,
        skills: catalogSafeSkills,
        contentTopics:
          sanitizedTopics.length > 0
            ? sanitizedTopics
            : ['معارف دینی و فرهنگی', 'تبیین رسانه‌ای'],
        activityCategory: (sanitizedCategories[0] as string) || 'media_content',
        audience: (sanitizedAudiences[0] as string) || 'general_public',
        geographicScope: demographicInsights?.geographyScope || 'iran',
        participationType: (sanitizedParticipation[0] as string) || 'individual',
        realOutputs: sanitizedOutputs,
        startDate: rawStartDate,
        endDateOrOngoing: rawEndDate || 'ادامه‌دار',
        experienceDuration: sanitizedExp,
        environments: environments.map((env) => ({
          url: env.url,
          platform: env.platform,
          title: env.title,
          membersCount: env.metrics?.membersCount,
          avgViews: env.metrics?.avgViewsLast30Posts,
          avgPostsLastWeek: env.metrics?.avgPostsLastWeek,
          engagementRate: env.metrics?.engagementRate,
          activityPulse: env.metrics?.activityPulse,
          ownershipVerified: false,
          crawled: crawlerMetricsMap.has(env.url),
        })),
        attachments: (Array.isArray(attachments) ? attachments : [])
          .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
          .map((a) => ({
            id: typeof a.id === 'string' ? a.id : undefined,
            name: String(a.name || 'پیوست'),
            category: (['image', 'video', 'audio', 'document', 'other'].includes(String(a.category))
              ? String(a.category)
              : 'other') as 'image' | 'video' | 'audio' | 'document' | 'other',
            mimeType: typeof a.mimeType === 'string' ? a.mimeType : undefined,
            textExcerpt: typeof a.textExcerpt === 'string' ? a.textExcerpt : undefined,
            hasOriginalityProof: false,
          })),
        rawAiConfidencePercent: finalConfidencePercent,
      });

      // Strictly cap verdicts & confidence when no independent evidence exists
      const safeVerdicts = roleSkillVerdicts
        .filter((v) => {
          const check = constrainRolesAndSkillsToCatalog(
            v.itemType === 'role' ? [v.name] : [],
            v.itemType === 'skill' ? [v.name] : [],
            officialCatalog
          );
          return v.itemType === 'role'
            ? check.validRoles.length > 0
            : check.validSkills.length > 0;
        })
        .map((v) => ({
          ...v,
          confidencePercent: preReview.hasIndependentEvidence
            ? Math.min(89, v.confidencePercent)
            : Math.min(85, v.confidencePercent),
          status:
            v.status === 'rejected_ai'
              ? ('rejected_ai' as const)
              : ('user_claimed_needs_docs' as const),
        }));

      const safeRequirements = initialRequirements.map((r) => ({
        ...r,
        aiDecision:
          r.aiDecision === 'verified_ai'
            ? ('requires_docs_dashboard' as const)
            : r.aiDecision,
        confidencePercent: Math.min(89, r.confidencePercent),
      }));

      const enrichedQuestions = needsClarification
        ? sanitizedQuestions.map((q) => {
            const enriched = enrichClarificationQuestionFromSmartDossier(q, finalPrimaryRole);
            return {
              ...enriched,
              fieldKey: enriched.itemType === 'skill' ? 'skills' : enriched.itemType === 'role' ? 'roles' : 'summary',
              evidenceGap: enriched.reason || 'نیازمند شفاف‌سازی یا مدرک مستقل',
              expectedEvidenceType:
                enriched.itemType === 'skill' ? 'media_samples' : 'document',
            };
          })
        : [];

      // Issue server-side QA session whenever questions are returned
      let issuedQaSessionId: string | undefined;
      if (enrichedQuestions.length > 0) {
        const qaSess = dossierRepo.createQaSession({
          userPhone: caller.phone || '',
          questions: enrichedQuestions.map((q) => ({
            id: q.id,
            fieldKey: q.fieldKey,
            evidenceGap: q.evidenceGap,
            expectedEvidenceType: q.expectedEvidenceType,
            itemType: q.itemType,
            itemName: q.itemName,
            options: (q.options || []).map((o) => ({
              id: o.id,
              label: o.label,
              claimAction: o.claimAction,
            })),
          })),
          maxQuestions: activePlaybook.maxQuestions || 4,
        });
        issuedQaSessionId = qaSess.sessionId;
      }

      const activePolicyMeta = dossierRepo.getPolicy();
      dossierRepo.appendAuditLog({
        eventType: 'ai_pre_review',
        actorId: caller.phone || 'user',
        actorRole: 'ai',
        caseId: '',
        policyVersion: activePolicyMeta.version,
        promptVersion: activePolicyMeta.promptVersion || 1,
        summary: `پیش‌بررسی هوشمند کارت فعالیت (${catalogSafeRoles.join('، ')}) — وضعیت: ${preReview.caseStatus}`,
        payload: {
          roles: catalogSafeRoles,
          skills: catalogSafeSkills,
          caseStatus: preReview.caseStatus,
          queuePriority: preReview.queuePriority,
          aiConfidence: preReview.scoreBreakdown.aiConfidence,
          hasIndependentEvidence: preReview.hasIndependentEvidence,
        },
      });

      res.json({
        preview: {
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim().slice(0, 100)
              : fallbackTitle,
          summary:
            typeof parsed.summary === 'string' && parsed.summary.trim()
              ? parsed.summary.trim().slice(0, 700)
              : fallbackSummary,
          roleHint:
            typeof parsed.roleHint === 'string' && parsed.roleHint.trim()
              ? parsed.roleHint.trim().slice(0, 90)
              : `${catalogSafeRoles[0] || finalPrimaryRole} · ${primaryCatalogSkill?.specialty || detectedSpecialty}`,
          detectedRole: catalogSafeRoles[0] || finalPrimaryRole,
          detectedRoles: catalogSafeRoles,
          detectedSpecialty: primaryCatalogSkill?.specialty || detectedSpecialty,
          detectedTendency: primaryCatalogSkill?.tendency || detectedTendency,
          detectedSkills: catalogSafeSkills,
          contentTopics:
            sanitizedTopics.length > 0
              ? sanitizedTopics
              : ['معارف دینی و فرهنگی', 'تبیین رسانه‌ای'],
          initialRequirements: safeRequirements,
          roleSkillVerdicts: safeVerdicts,
          demographicInsights,
          categories:
            sanitizedCategories.length > 0 ? sanitizedCategories : ['media_content'],
          experience: sanitizedExp,
          experienceBasis:
            typeof parsed.experienceBasis === 'string' && parsed.experienceBasis.trim()
              ? parsed.experienceBasis.trim().slice(0, 240)
              : sanitizedExp
              ? 'بر اساس شواهد موجود در لینک‌ها، پیوست‌ها و توضیحات شما پیشنهاد شده است.'
              : 'تخمین اولیه همیار هوشمند بر اساس داده‌های عمومی محیط فعالیت انجام شد.',
          participationTypes:
            sanitizedParticipation.length > 0 ? sanitizedParticipation : ['individual'],
          participationBasis:
            typeof parsed.participationBasis === 'string' && parsed.participationBasis.trim()
              ? parsed.participationBasis.trim().slice(0, 240)
              : 'بر اساس شرح فعالیت، شواهد لینک‌ها و فایل‌های پیوست پیشنهاد شده است.',
          audiences:
            sanitizedAudiences.length > 0 ? sanitizedAudiences : ['general_public'],
          outputs: sanitizedOutputs,
          startDate: rawStartDate,
          endDate: rawEndDate,
          channelMetrics: {
            membersCount,
            avgViewsLast30Posts,
            avgPostsLastWeek,
            engagementRate: computeEngagementRateServer(membersCount, avgViewsLast30Posts),
            activityPulse: avgPostsLastWeek
              ? inferActivityPulseFromWeeklyServer(Number(avgPostsLastWeek))
              : 'unknown',
            detectionSource: hasAnyMetric
              ? urlContextUsed || crawlerMetricsMap.size > 0
                ? 'web_and_url'
                : 'description'
              : 'unavailable',
            sources: groundingSources.length > 0 ? groundingSources : undefined,
            metricsNote,
          },
          environments,
          needsClarification,
          ambiguitySummary,
          qaSessionId: issuedQaSessionId,
          clarificationQuestions: enrichedQuestions,
          aiConfidence: preReview.scoreBreakdown.aiConfidence >= 75 ? 'medium' : 'low',
          aiConfidencePercent: preReview.scoreBreakdown.aiConfidence,
          caseStatus: preReview.caseStatus,
          queuePriority: preReview.queuePriority,
          fieldAssessments: preReview.fieldAssessments,
          evidenceRecords: preReview.evidenceRecords,
          scoreBreakdown: preReview.scoreBreakdown,
          specialistSummary: preReview.specialistSummary,
          requiresHumanApproval: true,
          aiReasoning: (() => {
            const rawReason =
              typeof parsed.aiReasoning === 'string' && parsed.aiReasoning.trim()
                ? parsed.aiReasoning.trim().slice(0, 420)
                : 'این پیشنهاد صرفاً پیش‌بررسی همیار هوشمند است و تأیید نهایی پس از بررسی مدارک توسط کارشناس انسانی انجام می‌شود.';
            if (activePlaybook.requireExplicitOwnershipDisclaimer === false) {
              return rawReason;
            }
            return rawReason
              .replace(/لینک([^،.\n]{0,35})تأیید\s*شده/g, 'لینک$1شناسایی شد (احراز مالکیت در میزکار انجام می‌شود)')
              .replace(/لینک([^،.\n]{0,35})تایید\s*شده/g, 'لینک$1شناسایی شد (احراز مالکیت در میزکار انجام می‌شود)');
          })(),
          urlContextUsed: urlContextUsed || crawlerMetricsMap.size > 0,
          model: usedModelName,
        },
      });
    } catch (err) {
      sendAiUpstreamError(res, err, 'AI_ANALYZE_LINKS', {
        isNoActiveModel: isNoActiveAiModelError(err),
        isRateLimit: isAiRateLimitError(err),
        isQuota: isQuotaExhaustedError(err),
      });
    }
  });

  router.post('/activity/detect-metrics', requireUser, crawlerRateLimit, async (req, res) => {
    try {
      const { links, description, screenshot, provider, modelId } = req.body as {
        links?: unknown;
        description?: unknown;
        screenshot?: { mimeType?: unknown; data?: unknown };
        provider?: 'auto' | 'ismc_qwen38' | 'gemini' | 'gapgpt';
        modelId?: string;
      };

      const geminiClient = getAiClient();
      const preferredModelId = typeof modelId === 'string' && modelId.trim() ? modelId.trim() : undefined;
      const activeManagedModels = getAiModelsRepository().getActiveModels(preferredModelId);

      const normalizedLinks: Array<{
        url: string;
        platform: string;
        platformLabel: string;
        handleOrDomain: string;
        telegramPreviewUrl: string | null;
      }> = [];
      const seenUrls = new Set<string>();

      if (links !== undefined) {
        if (!Array.isArray(links)) {
          sendError(res, 400, 'VALIDATION_ERROR', 'قالب فهرست لینک‌ها نامعتبر است.');
          return;
        }
        if (links.length > 10) {
          sendError(res, 400, 'VALIDATION_ERROR', 'حداکثر ۱۰ لینک در هر درخواست قابل بررسی است.');
          return;
        }
        for (const rawLink of links) {
          if (typeof rawLink !== 'string' || !rawLink.trim()) continue;
          const safeUrl = normalizeSafeHttpUrlServer(rawLink);
          if (!safeUrl) {
            sendError(
              res,
              400,
              'VALIDATION_ERROR',
              `نشانی «${String(rawLink).slice(0, 60)}» نامعتبر یا غیرمجاز است. فقط لینک‌های عمومی http/https مجاز هستند.`
            );
            return;
          }
          if (!seenUrls.has(safeUrl)) {
            seenUrls.add(safeUrl);
            const meta = detectPlatformServer(safeUrl);
            normalizedLinks.push({
              url: safeUrl,
              ...meta,
              telegramPreviewUrl: buildTelegramPreviewHint(safeUrl),
            });
          }
        }
      }

      let validScreenshot: { mimeType: string; data: string } | null = null;
      if (screenshot !== undefined && screenshot !== null) {
        if (typeof screenshot !== 'object') {
          sendError(res, 400, 'VALIDATION_ERROR', 'قالب فایل تصویر ارسالی نامعتبر است.');
          return;
        }
        const rawMime = String(screenshot.mimeType || '').trim().toLowerCase();
        if (!ALLOWED_SCREENSHOT_MIMES.has(rawMime)) {
          sendError(res, 400, 'VALIDATION_ERROR', 'فقط تصاویر با فرمت PNG، JPG یا WEBP برای تحلیل آمار مجاز هستند.');
          return;
        }
        const rawData = String(screenshot.data || '')
          .trim()
          .replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '')
          .replace(/\s+/g, '');
        if (!rawData || rawData.length > 7_000_000 || !/^[A-Za-z0-9+/=]+$/.test(rawData)) {
          sendError(res, 400, 'VALIDATION_ERROR', 'حجم یا ساختار تصویر ارسالی معتبر نیست (حداکثر ۵ مگابایت).');
          return;
        }
        validScreenshot = { mimeType: rawMime, data: rawData };
      }

      const cleanDescription =
        typeof description === 'string' ? description.trim().slice(0, 2500) : '';

      if (normalizedLinks.length === 0 && !validScreenshot && !cleanDescription) {
        sendError(res, 400, 'VALIDATION_ERROR', 'لطفاً حداقل یک لینک معتبر یا تصویر (اسکرین‌شات) صفحه کانال را وارد کنید.');
        return;
      }

      const systemInstruction = `شما «ابزار هوشمند تشخیص آمار کانال و رسانه» در سامانه اشراق هستید.
  وظیفه شما استخراج دقیق و صادقانه شاخص‌های عددی کانال/صفحه شامل:
  ۱. تعداد ممبرها / دنبال‌کنندگان / مشترکان (membersCount)
  ۲. میانگین بازدید ۳۰ پست اخیر کانال (avgViewsLast30Posts)
  ۳. میانگین تعداد پست منتشرشده در ۱ هفته اخیر (avgPostsLastWeek)
  ۴. وضعیت پویایی و استمرار انتشار کانال (activityPulse: یکی از very_active | active | moderate | low | unknown)

  قوانین حیاتی صداقت داده‌ای:
  - هرگز آمار جعلی یا حدسی نسازید! فقط اعدادی را گزارش کنید که واقعاً در تصویر ارسالی (اسکرین‌شات)، محتوای صفحه عمومی/پیش‌نمایش وب (مثل t.me/s/...)، نتایج جستجوی وب یا توضیحات کاربر وجود داشته باشد.
  - اعداد فارسی، عربی یا اختصاری مانند 14.5K، 2.3M، ۱۲٫۴ هزار یا ۳٬۵۰۰ را دقیق به عدد کامل انگلیسی بدون علامت کاما تبدیل کنید (مثلاً "14500").
  - اگر در اسکرین‌شات یا صفحه عمومی چندین پست اخیر همراه با تعداد بازدید (مثلاً آیکون چشم یا Views) دیده می‌شود، میانگین حسابی آن‌ها را محاسبه کنید و در metricsNote بنویسید میانگین بر اساس چند پست قابل مشاهده محاسبه شده است.
  - اگر تاریخ/ساعت پست‌های هفته اخیر دیده می‌شود، تعداد پست‌های منتشرشده در ۷ روز اخیر را بشمارید.
  - اگر بستر موردنظر (مانند برخی کانال‌های ایتا، بله، روبیکا یا اینستاگرام) دسترسی مستقیم عمومی به آمار را محدود کرده و تصویری هم ارسال نشده است، فیلدهای نامشخص را رشته خالی "" بگذارید، detectionSource را "unavailable" قرار دهید و در metricsNote به‌طور شفاف توضیح دهید که برای استخراج خودکار و دقیق آمار این پیام‌رسان می‌توانید اسکرین‌شات صفحه کانال را در همین ابزار بارگذاری کنید.
  - تمام متن‌های توضیحی باید فارسی روان، دقیق و با رعایت نیم‌فاصله باشد.`;

      const crawlResults = await Promise.all(
        normalizedLinks.slice(0, 5).map(async (item) => {
          const crawled = await crawlPublicChannelServer(item.url);
          return {
            url: item.url,
            label: item.platformLabel,
            snippet: crawled.snippet,
            extractedMetrics: crawled.extractedMetrics,
          };
        })
      );
      const validSnippets = crawlResults.filter(
        (s): s is Omit<typeof s, 'snippet'> & { snippet: string } => Boolean(s.snippet)
      );
      const firstCrawlerMetrics = crawlResults.find((r) => Boolean(r.extractedMetrics))?.extractedMetrics;

      const linksSummary =
        normalizedLinks.length > 0
          ? normalizedLinks
              .map((item, idx) => {
                const tgHint = item.telegramPreviewUrl
                  ? ` | پیش‌نمایش وب عمومی تلگرام: ${item.telegramPreviewUrl}`
                  : '';
                return `${idx + 1}. ${item.url} (پلتفرم: ${item.platformLabel} | شناسه: ${item.handleOrDomain}${tgHint})`;
              })
              .join('\n')
          : 'لینکی وارد نشده است (تحلیل صرفاً از روی تصویر یا توضیحات).';

      const fetchedPublicDataSection =
        validSnippets.length > 0
          ? `\n\nداده‌های واقعی خوانده‌شده از صفحه عمومی کانال:\n${validSnippets
              .map((s) => s.snippet)
              .join('\n\n')}\n(تاریخ امروز سرور برای شمارش پست‌های ۱ هفته اخیر: ${new Date().toISOString().slice(0, 10)})`
          : '';

      const userPrompt = `لینک‌های کانال/صفحه برای بررسی آمار:\n${linksSummary}${fetchedPublicDataSection}\n\nوضعیت تصویر (اسکرین‌شات) پیوست:\n${
        validScreenshot
          ? 'یک اسکرین‌شات واقعی از صفحه کانال/پیام‌رسان پیوست شده است؛ تمام اعداد ممبر، بازدید پست‌ها (آیکون چشم/Views) و تاریخ پست‌ها را با دقت کامل از تصویر استخراج کن.'
          : 'تصویری پیوست نشده است.'
      }\n\nتوضیحات تکمیلی کاربر:\n${
        cleanDescription || 'توضیح اضافه‌ای وارد نشده است.'
      }\n\nخروجی را دقیقاً به صورت یک شیء JSON معتبر با کلیدهای membersCount, avgViewsLast30Posts, avgPostsLastWeek, activityPulse, detectionSource, confidence, metricsNote برگردان.`;

      let parsed: Record<string, unknown> | null = null;
      let groundingSources: Array<{ title: string; url: string }> = validSnippets.map((s) => ({
        title: `صفحه عمومی ${s.label}`,
        url: s.url,
      }));
      let usedModel = activeManagedModels[0]?.modelId || 'gapgpt';

      const requestedProvider = provider || 'auto';
      const useManagedAi =
        requestedProvider !== 'gemini' && activeManagedModels.length > 0;

      if (useManagedAi) {
        const compactSnippet = validSnippets
          .map((s) => s.snippet.replace(/\s+/g, ' ').trim())
          .join('\n')
          .slice(0, 800);
        const compactMetricsSystem = `شما ابزار استخراج آمار کانال اشراق هستید. فقط JSON فشرده تک‌خطی معتبر برگردانید. اعداد جعلی نسازید؛ فقط اعداد واقعی از متن/تصویر بدهید و مقادیر نامشخص را "" بگذارید. فارسی روان با نیم‌فاصله بنویسید.`;
        const compactMetricsUser = `لینک‌ها:\n${linksSummary.slice(0, 400)}${
          compactSnippet
            ? `\nداده کرالر (تاریخ ${new Date().toISOString().slice(0, 10)}):\n${compactSnippet}`
            : ''
        }\nاسکرین‌شات: ${validScreenshot ? 'پیوست شده' : 'ندارد'}\nتوضیح: ${(cleanDescription || 'ندارد').slice(0, 500)}\nJSON با کلیدهای: membersCount, avgViewsLast30Posts, avgPostsLastWeek, activityPulse (very_active|active|moderate|low|unknown), detectionSource, confidence, metricsNote.`;
        try {
          const aiResult = await callActiveAiChatJson({
            systemInstruction: `${systemInstruction}\nخروجی باید صرفاً یک شیء JSON معتبر بدون متن اضافه باشد.`,
            userPrompt,
            compactSystemInstruction: compactMetricsSystem,
            compactUserPrompt: compactMetricsUser,
            screenshot: validScreenshot,
            preferredModelId,
            maxTokens: 1200,
            compactMaxTokens: 700,
          });
          parsed = aiResult.parsed;
          usedModel = aiResult.modelId;
        } catch (aiErr) {
          console.warn(
            '[API /api/activity/detect-metrics] External AI unavailable, using crawler/deterministic fallback:',
            aiErr instanceof Error ? aiErr.message : aiErr
          );
        }
      } else if (geminiClient) {
        usedModel = 'gemini-4-hydrogen';
        const contentParts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [{ text: userPrompt }];
        if (validScreenshot) {
          contentParts.push({
            inlineData: {
              mimeType: validScreenshot.mimeType,
              data: validScreenshot.data,
            },
          });
        }

        // Pass 1: Use URL Context + Google Search grounding when links exist
        if (normalizedLinks.length > 0) {
          try {
            const groundedResponse = await callWithTransientRetry(
              () =>
                geminiClient.models.generateContent({
                  model: 'gemini-4-hydrogen',
                  contents: [{ role: 'user', parts: contentParts }],
                  config: {
                    systemInstruction,
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                    tools: [{ urlContext: {} }, { googleSearch: {} }],
                  },
                }),
              1
            );
            const geminiSources = extractGroundingSourcesServer(groundedResponse);
            if (geminiSources.length > 0) groundingSources = geminiSources;
            const maybeJson = extractJsonObject(groundedResponse.text ?? '');
            if (maybeJson && typeof maybeJson.metricsNote === 'string') {
              parsed = maybeJson;
            }
          } catch (groundedErr) {
            console.warn(
              '[API /api/activity/detect-metrics] grounded pass fallback triggered:',
              groundedErr
            );
          }
        }

        // Pass 2: Structured JSON schema pass
        if (!parsed) {
          try {
            const structuredResponse = await callWithTransientRetry(
              () =>
                geminiClient.models.generateContent({
                  model: 'gemini-4-hydrogen',
                  contents: [{ role: 'user', parts: contentParts }],
                  config: {
                    systemInstruction,
                    thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                    responseMimeType: 'application/json',
                    responseSchema: METRICS_DETECTION_RESPONSE_SCHEMA,
                  },
                }),
              2
            );
            const rawText = (structuredResponse.text ?? '').trim();
            if (rawText) {
              parsed = JSON.parse(rawText) as Record<string, unknown>;
            }
          } catch (geminiErr) {
            console.warn('[API /api/activity/detect-metrics] Gemini failed, using fallback:', geminiErr);
          }
        }
      }

      if (!parsed) {
        usedModel = firstCrawlerMetrics ? 'public-crawler' : 'system-rules-engine';
        parsed = buildDeterministicMetricsResult({
          firstCrawlerMetrics,
          cleanDescription,
        });
      }

      if (!parsed) {
        throw new Error('پاسخ معتبری از ابزار تشخیص آمار دریافت نشد.');
      }

      const membersCount =
        sanitizeNumericMetricServer(parsed.membersCount) ||
        sanitizeNumericMetricServer(firstCrawlerMetrics?.membersCount);
      const avgViewsLast30Posts =
        sanitizeNumericMetricServer(parsed.avgViewsLast30Posts) ||
        sanitizeNumericMetricServer(firstCrawlerMetrics?.avgViewsLast30Posts);
      const avgPostsLastWeek =
        sanitizeNumericMetricServer(parsed.avgPostsLastWeek) ||
        sanitizeNumericMetricServer(firstCrawlerMetrics?.avgPostsLastWeek);
      const hasAnyMetric = Boolean(membersCount || avgViewsLast30Posts || avgPostsLastWeek);

      const rawPulse = String(parsed.activityPulse || '').trim();
      const activityPulse = VALID_ACTIVITY_PULSES.has(rawPulse)
        ? rawPulse
        : avgPostsLastWeek
        ? Number(avgPostsLastWeek) >= 14
          ? 'very_active'
          : Number(avgPostsLastWeek) >= 5
          ? 'active'
          : Number(avgPostsLastWeek) >= 2
          ? 'moderate'
          : 'low'
        : 'unknown';

      const rawSource = String(parsed.detectionSource || '').trim();
      const detectionSource = VALID_METRICS_SOURCES.has(rawSource)
        ? rawSource
        : hasAnyMetric
        ? validScreenshot
          ? 'screenshot_vision'
          : groundingSources.length > 0
          ? 'web_and_url'
          : 'description'
        : 'unavailable';

      const rawConf = String(parsed.confidence || '').trim();
      const confidence =
        rawConf === 'high' || rawConf === 'medium' || rawConf === 'low'
          ? rawConf
          : hasAnyMetric
          ? validScreenshot
            ? 'high'
            : 'medium'
          : 'low';

      const engagementRate = computeEngagementRateServer(membersCount, avgViewsLast30Posts);

      const metricsNote =
        typeof parsed.metricsNote === 'string' && parsed.metricsNote.trim()
          ? parsed.metricsNote.trim().slice(0, 380)
          : hasAnyMetric
          ? validScreenshot
            ? 'آمار کانال با تحلیل هوشمند تصویر پیوست‌شده توسط هوش مصنوعی استخراج شد.'
            : 'آمار کانال با بررسی لینک‌ها و منابع عمومی وب توسط هوش مصنوعی استخراج شد.'
          : 'این پیام‌رسان یا صفحه دسترسی مستقیم عمومی به آمار ممبر و بازدید را محدود کرده است. برای استخراج دقیق و خودکار، یک اسکرین‌شات از صفحه کانال در همین ابزار بارگذاری کنید.';

      res.json({
        model: usedModel,
        metrics: {
          membersCount,
          avgViewsLast30Posts,
          avgPostsLastWeek,
          engagementRate,
          activityPulse,
          detectionSource,
          confidence,
          metricsNote,
          sources: groundingSources.length > 0 ? groundingSources : undefined,
          detectedAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      sendAiUpstreamError(res, err, 'AI_DETECT_METRICS', {
        isNoActiveModel: isNoActiveAiModelError(err),
        isRateLimit: isAiRateLimitError(err),
        isQuota: isQuotaExhaustedError(err),
      });
    }
  });

  const VALID_VERIFICATION_METHODS = new Set([
    'bio_code',
    'meta_tag',
    'dns_or_file',
    'bot_message',
  ]);

  // Issue a server-side expiring single-use ownership verification challenge
  router.post('/activity/verify-environment/challenge', requireUser, crawlerRateLimit, (req, res) => {
    const caller = resolveCallerIdentity(req, db);
    const { url, platform, method } = (req.body || {}) as {
      url?: unknown;
      platform?: unknown;
      method?: unknown;
    };
    const safeUrl = normalizeSafeHttpUrlServer(String(url || ''));
    if (!safeUrl) {
      sendError(res, 400, 'VALIDATION_ERROR', 'نشانی محیط فعالیت برای صدور کد احراز معتبر نیست.');
      return;
    }
    const providerType = mapLegacyMethodToProvider(String(method || 'public_bio_code').trim());
    if (!providerType) {
      sendError(res, 400, 'VALIDATION_ERROR', 'روش انتخاب‌شده برای احراز مالکیت معتبر نیست.');
      return;
    }
    const challenge = dossierRepo.issueOwnershipChallenge({
      userPhone: caller.phone || '',
      normalizedUrl: safeUrl,
      platform: String(platform || 'other').trim().slice(0, 40),
      providerType,
    });
    res.status(201).json({
      ok: true,
      challengeId: challenge.id,
      verificationCode: challenge.code,
      providerType: challenge.providerType,
      expiresAt: challenge.expiresAt,
      url: challenge.normalizedUrl,
    });
  });

  // Real provider-based ownership verification (NEVER returns verified=true without real observation)
  router.post('/activity/verify-environment', requireUser, crawlerRateLimit, async (req, res) => {
    const caller = resolveCallerIdentity(req, db);
    const { url, platform, verificationCode, method } = (req.body || {}) as {
      url?: unknown;
      platform?: unknown;
      verificationCode?: unknown;
      method?: unknown;
    };

    const safeUrl = normalizeSafeHttpUrlServer(String(url || ''));
    if (!safeUrl) {
      sendError(res, 400, 'VALIDATION_ERROR', 'نشانی محیط فعالیت برای احراز مالکیت معتبر نیست.');
      return;
    }

    const codeStr = String(verificationCode || '').trim().toUpperCase();
    if (!/^ESH-\d{6}$/.test(codeStr)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'کد یکتای احراز مالکیت نامعتبر است.');
      return;
    }

    const providerType = mapLegacyMethodToProvider(String(method || '').trim());
    if (!providerType) {
      sendError(res, 400, 'VALIDATION_ERROR', 'روش انتخاب‌شده برای احراز مالکیت معتبر نیست.');
      return;
    }

    const challenge = dossierRepo.findValidOwnershipChallenge({
      userPhone: caller.phone || '',
      normalizedUrl: safeUrl,
      code: codeStr,
    });
    if (!challenge) {
      sendError(
        res,
        400,
        'CHALLENGE_NOT_FOUND',
        'این کد احراز توسط سرور برای حساب کاربری و این محیط صادر نشده است. لطفاً ابتدا کد جدید دریافت کنید.'
      );
      return;
    }
    if (challenge.consumedAt) {
      sendError(res, 400, 'CHALLENGE_CONSUMED', 'این کد احراز قبلاً مصرف شده است.');
      return;
    }
    if (Date.now() > new Date(challenge.expiresAt).getTime()) {
      dossierRepo.recordOwnershipChallengeResult({
        challengeId: challenge.id,
        userPhone: caller.phone || '',
        status: 'expired',
        observedEvidence: 'کد منقضی شده است.',
        verified: false,
      });
      sendError(res, 400, 'CHALLENGE_EXPIRED', 'مهلت اعتبار این کد احراز به پایان رسیده است. کد جدید دریافت کنید.');
      return;
    }

    const provider = getOwnershipVerificationProvider(providerType);
    const result = await provider.verify({
      userPhone: caller.phone || '',
      url: safeUrl,
      platform: String(platform || challenge.platform || 'other').trim().slice(0, 40),
      code: codeStr,
      providerType,
    });

    dossierRepo.recordOwnershipChallengeResult({
      challengeId: challenge.id,
      userPhone: caller.phone || '',
      status: result.status,
      observedEvidence: result.observedEvidence,
      verified: result.verified,
    });

    res.json({
      verified: result.verified,
      status: result.status,
      mode: result.status === 'prototype' ? 'prototype' : result.verified ? 'verified_live' : 'pending',
      providerType: result.providerType,
      platform: String(platform || challenge.platform || 'other').trim().slice(0, 40),
      url: safeUrl,
      observedEvidence: result.observedEvidence,
      verifiedAt: result.verified ? result.checkedAt : null,
      checkedAt: result.checkedAt,
      message: result.message,
    });
  });

  router.post('/diagnose', requireUser, aiRateLimit, async (req, res) => {
    try {
      const { activity, roleCatalog: clientRoleCatalog, followUpAnswers, provider, modelId } = req.body as {
        activity?: Record<string, unknown>;
        roleCatalog?: RoleCatalogItem[];
        followUpAnswers?: Array<{ question: string; answer: string }>;
        provider?: 'auto' | 'ismc_qwen38' | 'gemini' | 'gapgpt';
        modelId?: string;
      };

      const dbRoleCatalog = getRoleSkillsRepository().toRoleBankDataset().roles as RoleCatalogItem[];
      const roleCatalog =
        dbRoleCatalog.length > 0
          ? dbRoleCatalog
          : Array.isArray(clientRoleCatalog)
          ? clientRoleCatalog
          : [];

      const requestedProvider = provider || 'auto';
      const preferredModelId = typeof modelId === 'string' && modelId.trim() ? modelId.trim() : undefined;
      const activeManagedModels = getAiModelsRepository().getActiveModels(preferredModelId);
      const geminiClient = getAiClient();

      const useManagedAi =
        requestedProvider !== 'gemini' && activeManagedModels.length > 0;

      if (!activity || !Array.isArray(roleCatalog) || roleCatalog.length === 0) {
        sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات فعالیت یا ساختار بانک نقش‌ها ناقص است.');
        return;
      }

      // Build lookup sets for strict server-side validation
      const validRoleIds = new Set<string>();
      const validDomainIds = new Set<string>();
      const validSpecialtyIds = new Set<string>();
      const validTendencyIds = new Set<string>();

      const compactCatalog = roleCatalog.map((r) => {
        validRoleIds.add(r.id);
        return {
          id: r.id,
          title: r.title,
          domains: r.domains.map((d) => {
            validDomainIds.add(d.id);
            return {
              id: d.id,
              title: d.title,
              specialties: d.specialties.map((s) => {
                validSpecialtyIds.add(s.id);
                return {
                  id: s.id,
                  title: s.title,
                  tendencies: s.tendencies.map((t) => {
                    validTendencyIds.add(t.id);
                    return { id: t.id, title: t.title };
                  }),
                };
              }),
            };
          }),
        };
      });

      const systemInstruction = `شما موتور هوشمند تشخیص نقش، تخصص و گرایش در سامانه «اشراق» (شبکه کنشگری دینی در رسانه‌های نوین) هستید.
  قوانین بسیار مهم:
  ۱. هرگز نام نقش، حوزه تخصصی، تخصص یا گرایش جدیدی اختراع نکنید. تمام شناسه‌های خروجی باید دقیقاً از بانک رسمی ارائه‌شده در ورودی انتخاب شوند.
  ۲. تمام متن‌های توضیحی باید به زبان فارسی رسمی، دقیق، محترمانه و با رعایت نیم‌فاصله باشند.
  ۳. حداکثر ۲ تا ۴ نقش مرتبط را به ترتیب اولویت تطبیق پیشنهاد دهید.
  ۴. برای هر نقش پیشنهادی، دلایل شفاف و مبتنی بر شواهد واقعی متن و انتخاب‌های کاربر بنویسید.
  ۵. اگر توضیحات کاربر کوتاه یا مبهم است یا مستندات نمونه ثبت نشده، سطح اطمینان را «medium» یا «needs_more_info» قرار دهید و ۲ تا ۴ پرسش تکمیلی دقیق، کوتاه و متناسب با فعالیت کاربر مطرح کنید.
  ۶. مهارت‌های استخراج‌شده باید کاملاً مستند به متن و داده‌های کاربر باشند و سطح پیشنهادی یکی از این مقادیر باشد: familiar | beginner | intermediate | advanced | professional.
  ۷. تأکید بر صداقت تحلیلی: درصد تطبیق صرفاً نشان‌دهنده میزان همپوشانی اطلاعات ثبت‌شده با الگوی نقش است.`;

      const promptPayload = {
        activity,
        followUpAnswers: followUpAnswers || [],
        officialRoleBank: compactCatalog,
      };

      let parsed: Record<string, unknown> | null = null;
      let usedMode: 'ismc_qwen38' | 'ai' = 'ai';
      let usedModel = 'system-rules-engine';

      if (useManagedAi) {
        const sanitizeSummaryValue = (val: unknown): unknown => {
          if (typeof val === 'string') {
            if (val.startsWith('data:')) return '[media]';
            return val.slice(0, 400);
          }
          if (Array.isArray(val)) {
            return val.slice(0, 8).map(sanitizeSummaryValue);
          }
          if (val && typeof val === 'object') {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
              if (k === 'dataUrl' || k === 'base64' || k === 'inlineImage') continue;
              out[k] = sanitizeSummaryValue(v);
            }
            return out;
          }
          return val;
        };
        const compactActivity = sanitizeSummaryValue(activity);
        const compactFollowUps = Array.isArray(followUpAnswers)
          ? followUpAnswers.slice(-6).map((f) => ({
              q: String(f.question || '').slice(0, 140),
              a: String(f.answer || '').slice(0, 180),
            }))
          : [];
        const compactCatalogLines = compactCatalog
          .map((r) => {
            const specs = r.domains
              .flatMap((d) =>
                d.specialties.slice(0, 5).map(
                  (s) =>
                    `${d.id}:${d.title}>${s.id}:${s.title}${
                      s.tendencies.length > 0
                        ? `(${s.tendencies
                            .slice(0, 4)
                            .map((t) => `${t.id}:${t.title}`)
                            .join(',')})`
                        : ''
                    }`
                )
              )
              .slice(0, 10)
              .join(' | ');
            return `- ${r.id}:${r.title} => ${specs}`;
          })
          .join('\n')
          .slice(0, 2200);

        const compactDiagnoseSystem = `موتور تشخیص نقش، تخصص و گرایش سامانه «اشراق». فقط JSON فشرده تک‌خطی معتبر با شناسه‌های موجود در بانک رسمی برگردانید. ۲ تا ۴ نقش مرتبط، جملات کوتاه فارسی رسمی با نیم‌فاصله، سطوح مهارت: familiar|beginner|intermediate|advanced|professional، سطح اطمینان: strong|medium|needs_more_info.`;
        const compactPrompt = `فعالیت:\n${JSON.stringify(compactActivity).slice(0, 1400)}${
          compactFollowUps.length > 0 ? `\nپاسخ‌های تکمیلی:\n${JSON.stringify(compactFollowUps)}` : ''
        }\nبانک نقش‌ها (id:title):\n${compactCatalogLines}\nکلیدهای JSON: activity_summary, extracted_topics, confidence_level, suggested_roles ([{role_id,match_percentage,confidence_level,domain_ids,specialty_ids,tendency_ids,matching_reasons}]), detected_skills ([{name,role_id,specialty_id,suggested_level,reason,evidence_source}]), matching_reasons, missing_information, follow_up_questions ([{id,question,hint,quick_options}]).`;

        const fullPrompt = `اطلاعات فعالیت کنشگر و بانک رسمی نقش‌ها را تحلیل کن و فقط یک شیء JSON معتبر با کلیدهای زیر برگردان:
  activity_summary (string), extracted_topics (string[]), confidence_level ("strong"|"medium"|"needs_more_info"),
  suggested_roles ([{role_id, match_percentage, confidence_level, domain_ids, specialty_ids, tendency_ids, matching_reasons}]),
  detected_skills ([{name, role_id, specialty_id, suggested_level, reason, evidence_source}]),
  matching_reasons (string[]), missing_information (string[]),
  follow_up_questions ([{id, question, hint, quick_options}]).
  داده‌های ورودی:\n${JSON.stringify({ activity: compactActivity, followUpAnswers: followUpAnswers || [], officialRoleBank: compactCatalog })}`;

        try {
          const aiResult = await callActiveAiChatJson({
            systemInstruction: `${systemInstruction}\nخروجی باید صرفاً یک شیء JSON معتبر بدون متن اضافه باشد.`,
            userPrompt: fullPrompt,
            compactSystemInstruction: compactDiagnoseSystem,
            compactUserPrompt: compactPrompt,
            preferredModelId,
            maxTokens: 2500,
            compactMaxTokens: 1300,
          });
          parsed = aiResult.parsed;
          usedModel = aiResult.modelId;
          usedMode = aiResult.provider === 'ismc' ? 'ismc_qwen38' : 'ai';
        } catch (aiErr) {
          console.warn('[API /api/diagnose] External AI failed, switching to deterministic diagnosis:', aiErr);
        }
      } else if (geminiClient) {
        usedModel = 'gemini-4-hydrogen';
        try {
          const response = await geminiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `اطلاعات فعالیت کنشگر و بانک رسمی نقش‌ها را تحلیل کن و خروجی ساختاریافته برگردان:\n${JSON.stringify(
            promptPayload
          )}`,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                activity_summary: {
                  type: Type.STRING,
                  description: 'خلاصه ۲ تا ۳ جمله‌ای از فعالیت کنشگر به فارسی روان.',
                },
                extracted_topics: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '۳ تا ۶ موضوع کلیدی استخراج‌شده از فعالیت.',
                },
                confidence_level: {
                  type: Type.STRING,
                  description: 'یکی از مقادیر: strong | medium | needs_more_info',
                },
                suggested_roles: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      role_id: { type: Type.STRING },
                      match_percentage: { type: Type.INTEGER },
                      confidence_level: { type: Type.STRING },
                      domain_ids: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      specialty_ids: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      tendency_ids: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      matching_reasons: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: [
                      'role_id',
                      'match_percentage',
                      'confidence_level',
                      'domain_ids',
                      'specialty_ids',
                      'tendency_ids',
                      'matching_reasons',
                    ],
                  },
                },
                detected_skills: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      role_id: { type: Type.STRING },
                      specialty_id: { type: Type.STRING },
                      suggested_level: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      evidence_source: { type: Type.STRING },
                    },
                    required: [
                      'name',
                      'role_id',
                      'suggested_level',
                      'reason',
                      'evidence_source',
                    ],
                  },
                },
                matching_reasons: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                missing_information: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                follow_up_questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      question: { type: Type.STRING },
                      hint: { type: Type.STRING },
                      quick_options: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ['id', 'question'],
                  },
                },
              },
              required: [
                'activity_summary',
                'extracted_topics',
                'confidence_level',
                'suggested_roles',
                'detected_skills',
                'matching_reasons',
                'missing_information',
                'follow_up_questions',
              ],
            },
          },
        });

        const rawText = (response.text ?? '').trim();
          if (rawText) {
            parsed = JSON.parse(rawText) as Record<string, unknown>;
          }
        } catch (geminiErr) {
          console.warn('[API /api/diagnose] Gemini failed, switching to deterministic diagnosis:', geminiErr);
        }
      }

      if (!parsed) {
        usedMode = 'ai';
        usedModel = 'system-rules-engine';
        parsed = buildDeterministicRoleDiagnosis({
          activity,
          roleCatalog,
          followUpAnswers,
        });
      }

      // Strictly filter IDs against the official role bank
      const validLevels = new Set([
        'familiar',
        'beginner',
        'intermediate',
        'advanced',
        'professional',
      ]);
      const validConfidence = new Set(['strong', 'medium', 'needs_more_info']);

      const sanitizedSuggestedRoles = Array.isArray(parsed.suggested_roles)
        ? parsed.suggested_roles
            .filter((item: { role_id?: string }) => item && validRoleIds.has(String(item.role_id)))
            .map((item: {
              role_id: string;
              match_percentage?: number;
              confidence_level?: string;
              domain_ids?: string[];
              specialty_ids?: string[];
              tendency_ids?: string[];
              matching_reasons?: string[];
            }) => ({
              role_id: item.role_id,
              match_percentage: Math.max(25, Math.min(96, Number(item.match_percentage) || 68)),
              confidence_level: validConfidence.has(String(item.confidence_level))
                ? item.confidence_level
                : 'medium',
              domain_ids: (item.domain_ids || []).filter((id) => validDomainIds.has(id)),
              specialty_ids: (item.specialty_ids || []).filter((id) => validSpecialtyIds.has(id)),
              tendency_ids: (item.tendency_ids || []).filter((id) => validTendencyIds.has(id)),
              matching_reasons: Array.isArray(item.matching_reasons)
                ? item.matching_reasons.filter(Boolean).slice(0, 5)
                : [],
            }))
        : [];

      const sanitizedSkills = Array.isArray(parsed.detected_skills)
        ? parsed.detected_skills
            .filter((s: { name?: string }) => s && typeof s.name === 'string' && s.name.trim())
            .map((s: {
              name: string;
              role_id?: string;
              specialty_id?: string;
              suggested_level?: string;
              reason?: string;
              evidence_source?: string;
            }, idx: number) => ({
              id: `ai-skill-${idx + 1}`,
              name: s.name.trim(),
              role_id: validRoleIds.has(String(s.role_id))
                ? String(s.role_id)
                : sanitizedSuggestedRoles[0]?.role_id || roleCatalog[0].id,
              specialty_id: validSpecialtyIds.has(String(s.specialty_id))
                ? String(s.specialty_id)
                : undefined,
              suggested_level: validLevels.has(String(s.suggested_level))
                ? s.suggested_level
                : 'intermediate',
              reason: s.reason || 'استخراج‌شده از شرح فعالیت ثبت‌شده',
              evidence_source: s.evidence_source || 'شرح فعالیت',
              status: 'suggested',
            }))
        : [];

      const suggested_role_ids = sanitizedSuggestedRoles.map((r: { role_id: string }) => r.role_id);
      const suggested_domain_ids = Array.from(
        new Set(sanitizedSuggestedRoles.flatMap((r: { domain_ids: string[] }) => r.domain_ids))
      );
      const suggested_specialty_ids = Array.from(
        new Set(sanitizedSuggestedRoles.flatMap((r: { specialty_ids: string[] }) => r.specialty_ids))
      );
      const suggested_tendency_ids = Array.from(
        new Set(sanitizedSuggestedRoles.flatMap((r: { tendency_ids: string[] }) => r.tendency_ids))
      );

      res.json({
        mode: usedMode,
        model: usedModel,
        activity_summary: parsed.activity_summary || '',
        extracted_topics: Array.isArray(parsed.extracted_topics) ? parsed.extracted_topics : [],
        detected_skills: sanitizedSkills,
        suggested_roles: sanitizedSuggestedRoles,
        suggested_role_ids,
        suggested_domain_ids,
        suggested_specialty_ids,
        suggested_tendency_ids,
        matching_reasons: Array.isArray(parsed.matching_reasons) ? parsed.matching_reasons : [],
        confidence_level: validConfidence.has(String(parsed.confidence_level))
          ? parsed.confidence_level
          : 'medium',
        missing_information: Array.isArray(parsed.missing_information)
          ? parsed.missing_information
          : [],
        follow_up_questions: Array.isArray(parsed.follow_up_questions)
          ? parsed.follow_up_questions.slice(0, 4)
          : [],
        generated_at: new Date().toISOString(),
      });
    } catch (err) {
      sendAiUpstreamError(res, err, 'AI_DIAGNOSE', {
        isNoActiveModel: isNoActiveAiModelError(err),
        isRateLimit: isAiRateLimitError(err),
        isQuota: isQuotaExhaustedError(err),
      });
    }
  });

  router.post('/activity/interactive-qa', requireUser, aiRateLimit, async (req, res) => {
    try {
      const {
        cardContext,
        targetRole,
        targetSpecialty,
        userGoalNote,
        history,
        turnNumber,
      } = req.body as {
        cardContext?: {
          title?: string;
          summary?: string;
          detectedRoles?: string[];
          detectedSpecialty?: string;
          detectedTendency?: string;
          detectedSkills?: string[];
          contentTopics?: string[];
          links?: string[];
          currentConfidencePercent?: number;
          existingVerdicts?: Array<{
            itemType?: string;
            name?: string;
            status?: string;
            confidencePercent?: number;
          }>;
        };
        targetRole?: string;
        targetSpecialty?: string;
        userGoalNote?: string;
        history?: Array<{
          sender?: string;
          text?: string;
          selectedOptionLabel?: string;
          claimAction?: string;
          targetItemName?: string;
          targetItemType?: string;
          extraNote?: string;
        }>;
        turnNumber?: number;
      };

      const activeManagedModels = getAiModelsRepository().getActiveModels();
      const geminiClient = getAiClient();

      const cleanTurn = Math.max(0, Math.min(6, Number(turnNumber) || 0));
      const cleanTargetRole = typeof targetRole === 'string' ? targetRole.trim().slice(0, 80) : '';
      const cleanTargetSpecialty =
        typeof targetSpecialty === 'string' ? targetSpecialty.trim().slice(0, 100) : '';
      const cleanGoalNote =
        typeof userGoalNote === 'string' ? userGoalNote.trim().slice(0, 600) : '';

      const sanitizedHistory = Array.isArray(history)
        ? history.slice(-12).map((h) => ({
            sender: h?.sender === 'user' ? 'user' : 'ai',
            text: String(h?.text || '').trim().slice(0, 450),
            selectedOptionLabel: h?.selectedOptionLabel
              ? String(h.selectedOptionLabel).trim().slice(0, 180)
              : undefined,
            claimAction:
              h?.claimAction === 'confirm_claim' ||
              h?.claimAction === 'deny_claim' ||
              h?.claimAction === 'clarify'
                ? h.claimAction
                : undefined,
            targetItemName: h?.targetItemName
              ? String(h.targetItemName).trim().slice(0, 90)
              : undefined,
            targetItemType:
              h?.targetItemType === 'role' ||
              h?.targetItemType === 'specialty' ||
              h?.targetItemType === 'skill'
                ? h.targetItemType
                : undefined,
            extraNote: h?.extraNote ? String(h.extraNote).trim().slice(0, 260) : undefined,
          }))
        : [];

      const userTurns = sanitizedHistory.filter((h) => h.sender === 'user');
      const lastUserTurn = userTurns[userTurns.length - 1];
      const mustForceResolve =
        cleanTurn >= 3 ||
        userTurns.length >= 3 ||
        lastUserTurn?.claimAction === 'confirm_claim' ||
        lastUserTurn?.claimAction === 'deny_claim';

      const ctxTitle = cardContext?.title ? String(cardContext.title).trim().slice(0, 120) : '';
      const ctxSummary = cardContext?.summary ? String(cardContext.summary).trim().slice(0, 700) : '';
      const ctxRoles = Array.isArray(cardContext?.detectedRoles)
        ? cardContext.detectedRoles.map((r) => String(r || '').trim()).filter(Boolean).slice(0, 6)
        : [];
      const ctxSpecialty = cardContext?.detectedSpecialty
        ? String(cardContext.detectedSpecialty).trim().slice(0, 100)
        : '';
      const ctxTendency = cardContext?.detectedTendency
        ? String(cardContext.detectedTendency).trim().slice(0, 100)
        : '';
      const ctxSkills = Array.isArray(cardContext?.detectedSkills)
        ? cardContext.detectedSkills.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
        : [];
      const ctxTopics = Array.isArray(cardContext?.contentTopics)
        ? cardContext.contentTopics.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 6)
        : [];
      const ctxLinks = Array.isArray(cardContext?.links)
        ? cardContext.links.map((l) => String(l || '').trim()).filter(Boolean).slice(0, 5)
        : [];
      const initialConfidence =
        typeof cardContext?.currentConfidencePercent === 'number' &&
        Number.isFinite(cardContext.currentConfidencePercent)
          ? Math.max(25, Math.min(99, Math.round(cardContext.currentConfidencePercent)))
          : 68;

      const focusRoleName = cleanTargetRole || ctxRoles[0] || 'آفرینشگر';
      const focusRoleDef = getRoleDefinitionServer(focusRoleName);
      const roleDefinitionsGuide = Object.entries(ESHRAGH_ROLE_DEFINITIONS)
        .map(([name, def]) => `- ${name}: ${def}`)
        .join('\n');

      const systemInstruction = `شما مصاحبه‌گر هوشمند احراز نقش و تخصص در سامانه کنشگری رسانه‌ای «اشراق» هستید.
  وظیفه شما برگزاری یک گفت‌وگوی پرسش و پاسخ تعاملی، دقیق، کوتاه و گزینه‌محور با کنشگر برای برطرف کردن موارد عدم قطعیت (اطمینان زیر ۹۰ درصد) در احراز «نقش»، «تخصص»، «گرایش» و «مهارت‌ها» است.

  تعاریف رسمی ۸ نقش اصلی اشراق:
  ${roleDefinitionsGuide}

  اصول الزامی این جلسه پرسش و پاسخ:
  ۱. آستانه قطعیت هوش مصنوعی دقیقاً ۹۰ درصد است. تا زمانی که اطمینان به ۹۰٪ نرسیده و ابهام وجود دارد، در هر نوبت فقط «یک» پرسش متمرکز، هوشمند و قابل پاسخ با گزینه‌های لمسی (۲ تا ۴ گزینه کوتاه بدون نیاز به تایپ) بپرسید.
  ۲. در هر نوبت، تعریف رسمی نقش یا تخصص مورد بررسی را شفاف بیاورید (targetItemDefinition) و به زبان کوتاه توضیح دهید چه ابهامی باقی مانده است (uncertaintyReason).
  ۳. وقتی کاربر پاسخی می‌دهد:
     - اگر شواهد و پاسخ‌های کاربر اطمینان شما را به ۹۰ درصد یا بالاتر رساند => sessionStatus را "resolved" بگذارید و verdict را "confirmed_ai" با confidencePercent >= 90 ثبت کنید.
     - اگر شواهد مستقل کافی نیست اما کاربر پس از مطالعه تعریف رسمی نقش/تخصص با گزینه confirm_claim تأیید کرد که آن را دارد => sessionStatus را "resolved" بگذارید و verdict را "user_claimed_needs_docs" ثبت کنید و در requiredDocumentHint دقیق مشخص کنید چه مستنداتی باید در داشبورد ارسال شود.
     - اگر از پاسخ‌های کاربر (یا گزینه deny_claim) قطعا مشخص شد شرایط اخذ آن نقش/تخصص را ندارد => sessionStatus را "resolved" بگذارید و verdict را "rejected_ai" با دلیل روشن ثبت کنید.
  ۴. ${
        mustForceResolve
          ? 'در این نوبت حتماً جلسه را به قطعیت برسانید و sessionStatus را دقیقاً "resolved" همراه با شیء resolution کامل برگردانید.'
          : 'در گزینه‌های پرسش (nextQuestion.options)، علاوه بر گزینه‌های شفاف‌ساز تخصصی (claimAction: "clarify")، در نوبت دوم به بعد حتماً امکان تأیید نهایی با ارسال مستندات ("confirm_claim") و عدم شمول ("deny_claim") را هم قرار دهید تا گفتگو قفل نشود.'
      }
  ۵. خروجی باید منحصراً یک JSON معتبر (بدون توضیح اضافه بیرون JSON) با ساختار زیر باشد:
  {
    "sessionStatus": "asking" | "resolved",
    "aiMessage": "پیام کوتاه و مودبانه تحلیل هوش مصنوعی به فارسی رسمی",
    "currentConfidencePercent": 78,
    "targetItemType": "role" | "specialty" | "skill",
    "targetItemName": "نام نقش یا تخصص مورد ارزیابی",
    "targetItemDefinition": "تعریف رسمی و روشن نقش یا تخصص",
    "uncertaintyReason": "علت دقیق عدم قطعیت فعلی (در حالت asking)",
    "nextQuestion": {
      "id": "qa-q-1",
      "question": "متن پرسش دقیق و کوتاه",
      "multiSelect": false,
      "options": [
        { "id": "opt-1", "label": "گزینه کوتاه اول", "hint": "توضیح کوتاه تک‌خطی", "claimAction": "clarify" }
      ]
    },
    "resolution": {
      "detectedRoles": ["آفرینشگر"],
      "detectedSpecialty": "تخصص قطعی‌شده",
      "detectedTendency": "گرایش قطعی‌شده",
      "detectedSkills": ["مهارت ۱", "مهارت ۲"],
      "finalConfidencePercent": 93,
      "summary": "جمع‌بندی کوتاه تصمیم قطعی هوش مصنوعی",
      "verdicts": [
        {
          "id": "v-qa-1",
          "itemType": "role",
          "name": "آفرینشگر",
          "definition": "تعریف رسمی",
          "confidencePercent": 93,
          "status": "confirmed_ai" | "user_claimed_needs_docs" | "rejected_ai",
          "reasoning": "مبنای دقیق تصمیم قطعی",
          "requiredDocumentHint": "در صورت نیاز به مستندات در داشبورد"
        }
      ]
    }
  }`;

      const historyText =
        sanitizedHistory.length > 0
          ? sanitizedHistory
              .map((h, idx) => {
                if (h.sender === 'ai') {
                  return `نوبت ${idx + 1} [هوش مصنوعی]: ${h.text}`;
                }
                const parts = [
                  h.selectedOptionLabel ? `گزینه انتخابی: «${h.selectedOptionLabel}»` : '',
                  h.claimAction ? `(نوع اقدام: ${h.claimAction})` : '',
                  h.extraNote ? `توضیح تکمیلی کاربر: «${h.extraNote}»` : '',
                  !h.selectedOptionLabel && h.text ? h.text : '',
                ].filter(Boolean);
                return `نوبت ${idx + 1} [پاسخ کنشگر]: ${parts.join(' | ')}`;
              })
              .join('\n')
          : 'شروع جلسه جدید (نوبت ۰) — هنوز پرسشی پرسیده نشده است.';

      const userPrompt = `اطلاعات فعلی پرونده کنشگر:
  - عنوان فعالیت: ${ctxTitle || 'ارزیابی مستقیم نقش و تخصص'}
  - شرح فعالیت: ${ctxSummary || cleanGoalNote || 'ثبت نشده'}
  - نقش‌های فعلی: ${ctxRoles.length > 0 ? ctxRoles.join('، ') : 'نامشخص'}
  - نقش هدف برای بررسی عدم قطعیت: ${cleanTargetRole || focusRoleName}
  - تخصص فعلی یا هدف: ${cleanTargetSpecialty || ctxSpecialty || 'نامشخص'}
  - گرایش فعلی: ${ctxTendency || 'نامشخص'}
  - مهارت‌های فعلی: ${ctxSkills.length > 0 ? ctxSkills.join('، ') : 'نامشخص'}
  - موضوعات محتوایی: ${ctxTopics.length > 0 ? ctxTopics.join('، ') : 'نامشخص'}
  - لینک‌های مرتبط: ${ctxLinks.length > 0 ? ctxLinks.join(' | ') : 'ندارد'}
  - درصد اطمینان اولیه: ${initialConfidence}%
  - شماره نوبت فعلی: ${cleanTurn}

  تاریخچه گفت‌وگوی این جلسه:
  ${historyText}

  لطفاً خروجی JSON دقیق این نوبت را تولید کن.`;

      let parsed: Record<string, unknown> | null = null;
      let usedModel = activeManagedModels[0]?.modelId || 'gapgpt';

      if (activeManagedModels.length > 0) {
        const compactQaRoles =
          'آفرینشگر (تولید اثر)، توزیعگر (انتشار/کانال)، متفکر رسانه (تحلیل/راهبرد)، پیشران (مدیریت/تیم)، تعاملگر (گفت‌وگو/مخاطب)، سفیر (شبکه‌سازی)، مرجع پاسخ (پاسخ شبهات)، فناور (فنی/دیجیتال)';
        const compactQaSystem = `مصاحبه‌گر هوشمند احراز نقش و تخصص اشراق. فقط یک JSON فشرده تک‌خطی معتبر برگردانید.
  نقش‌ها: ${compactQaRoles}.
  قوانین: آستانه قطعیت ۹۰٪ است؛ در هر نوبت ۱ پرسش گزینه‌ای کوتاه (۲ تا ۴ گزینه) بپرسید و تعریف نقش/تخصص (targetItemDefinition) و علت ابهام (uncertaintyReason) را بیاورید. اگر اطمینان >= 90 => sessionStatus="resolved", status="confirmed_ai"؛ تأیید با confirm_claim بدون شاهد مستقل => "user_claimed_needs_docs"؛ رد => "rejected_ai". ${
          mustForceResolve
            ? 'در این نوبت حتماً sessionStatus="resolved" و resolution کامل برگردانید.'
            : 'از نوبت دوم به بعد گزینه‌های confirm_claim و deny_claim را هم قرار دهید.'
        }
  ساختار JSON: {sessionStatus:"asking"|"resolved", aiMessage, currentConfidencePercent, targetItemType:"role"|"specialty"|"skill", targetItemName, targetItemDefinition, uncertaintyReason, nextQuestion:{id,question,multiSelect,options:[{id,label,hint,claimAction:"clarify"|"confirm_claim"|"deny_claim"}]}, resolution:{detectedRoles,detectedSpecialty,detectedTendency,detectedSkills,finalConfidencePercent,summary,verdicts:[{id,itemType,name,definition,confidencePercent,status,reasoning,requiredDocumentHint}]}}.`;

        const compactQaHistory =
          sanitizedHistory.length > 0
            ? sanitizedHistory
                .slice(-6)
                .map((h, idx) => {
                  if (h.sender === 'ai') {
                    return `نوبت ${idx + 1} [AI]: ${h.text.slice(0, 140)}`;
                  }
                  const parts = [
                    h.selectedOptionLabel ? `انتخاب: «${h.selectedOptionLabel.slice(0, 90)}»` : '',
                    h.claimAction ? `[${h.claimAction}]` : '',
                    h.extraNote ? `توضیح: «${h.extraNote.slice(0, 120)}»` : '',
                    !h.selectedOptionLabel && h.text ? h.text.slice(0, 120) : '',
                  ].filter(Boolean);
                  return `نوبت ${idx + 1} [کاربر]: ${parts.join(' | ')}`;
                })
                .join('\n')
            : 'شروع جلسه (نوبت ۰)';

        const compactQaUser = `عنوان: ${(ctxTitle || 'ارزیابی نقش').slice(0, 100)}
  شرح: ${(ctxSummary || cleanGoalNote || 'ثبت نشده').slice(0, 450)}
  نقش‌ها: ${ctxRoles.join('، ') || 'نامشخص'} | هدف: ${cleanTargetRole || focusRoleName}
  تخصص: ${(cleanTargetSpecialty || ctxSpecialty || 'نامشخص').slice(0, 80)} | گرایش: ${(ctxTendency || 'نامشخص').slice(0, 80)}
  مهارت‌ها: ${ctxSkills.slice(0, 6).join('، ') || 'نامشخص'}
  لینک‌ها: ${ctxLinks.slice(0, 3).join(' | ').slice(0, 200) || 'ندارد'}
  اطمینان اولیه: ${initialConfidence}٪ | نوبت: ${cleanTurn}
  تاریخچه:\n${compactQaHistory}`;

        try {
          const aiResult = await callActiveAiChatJson({
            systemInstruction,
            userPrompt,
            compactSystemInstruction: compactQaSystem,
            compactUserPrompt: compactQaUser,
            maxTokens: 1600,
            compactMaxTokens: 1000,
          });
          parsed = aiResult.parsed;
          usedModel = aiResult.modelId;
        } catch (qaErr) {
          console.warn(
            '[API /api/activity/interactive-qa] External AI unavailable, using deterministic Q&A engine:',
            qaErr instanceof Error ? qaErr.message : qaErr
          );
        }
      } else if (geminiClient) {
        usedModel = 'gemini-2.5-flash';
        try {
          const geminiRes = await callWithTransientRetry(() =>
            geminiClient.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: userPrompt,
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
                temperature: 0.2,
              },
            })
          );
          parsed = extractJsonObject(geminiRes.text || '');
        } catch (geminiQaErr) {
          console.warn('[API /api/activity/interactive-qa] Gemini failed, using fallback:', geminiQaErr);
        }
      }

      if (!parsed) {
        usedModel = 'system-rules-engine';
        parsed = buildDeterministicInteractiveQaTurn({
          focusRoleName,
          focusRoleDef,
          ctxRoles,
          ctxSpecialty,
          ctxTendency,
          ctxSkills,
          initialConfidence,
          cleanTurn,
          mustForceResolve,
          sanitizedHistory: sanitizedHistory as Array<{
            sender: 'ai' | 'user';
            text: string;
            selectedOptionLabel?: string;
            claimAction?: string;
            extraNote?: string;
          }>,
        });
      }

      const rawStatus = String(parsed.sessionStatus || '').trim();
      const isResolved = mustForceResolve || rawStatus === 'resolved';

      const targetItemType =
        parsed.targetItemType === 'specialty' || parsed.targetItemType === 'skill'
          ? parsed.targetItemType
          : 'role';
      const targetItemName =
        typeof parsed.targetItemName === 'string' && parsed.targetItemName.trim()
          ? parsed.targetItemName.trim().slice(0, 90)
          : targetItemType === 'specialty'
          ? cleanTargetSpecialty || ctxSpecialty || 'تخصص رسانه‌ای'
          : focusRoleName;
      const targetItemDefinition =
        typeof parsed.targetItemDefinition === 'string' && parsed.targetItemDefinition.trim()
          ? parsed.targetItemDefinition.trim().slice(0, 320)
          : targetItemType === 'role'
          ? getRoleDefinitionServer(targetItemName)
          : focusRoleDef;

      const rawConf = Number(parsed.currentConfidencePercent);
      const currentConfidencePercent = Number.isFinite(rawConf)
        ? Math.max(20, Math.min(99, Math.round(rawConf)))
        : isResolved
        ? 92
        : Math.min(86, initialConfidence + cleanTurn * 6);

      const aiMessage =
        typeof parsed.aiMessage === 'string' && parsed.aiMessage.trim()
          ? parsed.aiMessage.trim().slice(0, 500)
          : isResolved
          ? 'بر اساس گفت‌وگوی انجام‌شده، وضعیت احراز نقش و تخصص شما به قطعیت رسید.'
          : 'برای رسیدن به اطمینان بالای ۹۰٪ در احراز نقش و تخصص شما، لطفاً به پرسش زیر پاسخ دهید.';

      if (isResolved) {
        const rawRes =
          parsed.resolution && typeof parsed.resolution === 'object'
            ? (parsed.resolution as Record<string, unknown>)
            : {};

        const rawVerdicts = Array.isArray(rawRes.verdicts) ? rawRes.verdicts : [];
        let verdicts: SanitizedRoleSkillVerdictServer[] = rawVerdicts
          .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
          .slice(0, 6)
          .map((v, idx) => {
            const itemType: 'role' | 'skill' = v.itemType === 'skill' ? 'skill' : 'role';
            const name = String(v.name || targetItemName).trim().slice(0, 80) || targetItemName;
            const vConfRaw = Number(v.confidencePercent);
            let vConf = Number.isFinite(vConfRaw)
              ? Math.max(15, Math.min(99, Math.round(vConfRaw)))
              : currentConfidencePercent;
            let status: 'confirmed_ai' | 'user_claimed_needs_docs' | 'rejected_ai' =
              v.status === 'confirmed_ai' ||
              v.status === 'user_claimed_needs_docs' ||
              v.status === 'rejected_ai'
                ? v.status
                : vConf >= 90
                ? 'confirmed_ai'
                : lastUserTurn?.claimAction === 'deny_claim'
                ? 'rejected_ai'
                : 'user_claimed_needs_docs';

            if (lastUserTurn?.claimAction === 'deny_claim' && name === targetItemName) {
              status = 'rejected_ai';
            }
            if (status === 'confirmed_ai' && vConf < 90) {
              status =
                lastUserTurn?.claimAction === 'confirm_claim'
                  ? 'user_claimed_needs_docs'
                  : 'confirmed_ai';
              if (status === 'confirmed_ai') vConf = 92;
            }

            return {
              id: `v-qa-${Date.now()}-${idx + 1}`,
              itemType,
              name,
              definition:
                typeof v.definition === 'string' && v.definition.trim()
                  ? v.definition.trim().slice(0, 280)
                  : itemType === 'role'
                  ? getRoleDefinitionServer(name)
                  : targetItemDefinition,
              confidencePercent: vConf,
              status,
              reasoning:
                typeof v.reasoning === 'string' && v.reasoning.trim()
                  ? v.reasoning.trim().slice(0, 320)
                  : status === 'confirmed_ai'
                  ? 'بر اساس پاسخ‌های دقیق شما در جلسه پرسش و پاسخ تعاملی، اطمینان هوش مصنوعی به بالای ۹۰٪ رسید.'
                  : status === 'user_claimed_needs_docs'
                  ? 'شما با مطالعه تعریف رسمی، مالکیت این عنوان را تأیید کردید؛ برای احراز نهایی ارسال مستندات در داشبورد الزامی است.'
                  : 'بر اساس پاسخ‌های جلسه پرسش و پاسخ، شرایط احراز این عنوان در این فعالیت محرز نشد.',
              requiredDocumentHint:
                status === 'user_claimed_needs_docs'
                  ? typeof v.requiredDocumentHint === 'string' && v.requiredDocumentHint.trim()
                    ? v.requiredDocumentHint.trim().slice(0, 240)
                    : `ارسال نمونه‌کار، لینک اجرایی یا گواهی مرتبط با «${name}» از طریق داشبورد کاربری.`
                  : undefined,
            };
          });

        if (verdicts.length === 0) {
          const fallbackStatus: 'confirmed_ai' | 'user_claimed_needs_docs' | 'rejected_ai' =
            lastUserTurn?.claimAction === 'deny_claim'
              ? 'rejected_ai'
              : currentConfidencePercent >= 90
              ? 'confirmed_ai'
              : 'user_claimed_needs_docs';

          verdicts = [
            {
              id: `v-qa-${Date.now()}-1`,
              itemType: targetItemType === 'skill' ? 'skill' : 'role',
              name: targetItemName,
              definition: targetItemDefinition,
              confidencePercent:
                fallbackStatus === 'confirmed_ai'
                  ? Math.max(90, currentConfidencePercent)
                  : currentConfidencePercent,
              status: fallbackStatus,
              reasoning: aiMessage,
              requiredDocumentHint:
                fallbackStatus === 'user_claimed_needs_docs'
                  ? `ارسال نمونه‌کار یا شاهد اجرایی مرتبط با «${targetItemName}» در داشبورد کاربری.`
                  : undefined,
            },
          ];
        }

        const rejectedNames = new Set(
          verdicts.filter((v) => v.status === 'rejected_ai').map((v) => v.name)
        );

        const rawDetectedRoles = Array.isArray(rawRes.detectedRoles)
          ? rawRes.detectedRoles.map((r) => String(r || '').trim()).filter(Boolean)
          : [];
        const approvedRoleVerdicts = verdicts
          .filter((v) => v.itemType === 'role' && v.status !== 'rejected_ai')
          .map((v) => v.name);
        const mergedRoles = Array.from(
          new Set([...approvedRoleVerdicts, ...rawDetectedRoles, ...ctxRoles])
        )
          .filter((r) => !rejectedNames.has(r))
          .slice(0, 4);

        const detectedSpecialty =
          typeof rawRes.detectedSpecialty === 'string' && rawRes.detectedSpecialty.trim()
            ? rawRes.detectedSpecialty.trim().slice(0, 100)
            : cleanTargetSpecialty || ctxSpecialty || 'تولید و راهبری محتوای رسانه‌ای';

        const detectedTendency =
          typeof rawRes.detectedTendency === 'string' && rawRes.detectedTendency.trim()
            ? rawRes.detectedTendency.trim().slice(0, 100)
            : ctxTendency || 'فرهنگی و معارفی';

        const rawSkills = Array.isArray(rawRes.detectedSkills)
          ? rawRes.detectedSkills.map((s) => String(s || '').trim()).filter(Boolean)
          : [];
        const mergedSkills = Array.from(new Set([...rawSkills, ...ctxSkills]))
          .filter((s) => !rejectedNames.has(s))
          .slice(0, 6);

        const finalConfRaw = Number(rawRes.finalConfidencePercent);
        const hasConfirmed = verdicts.some((v) => v.status === 'confirmed_ai');
        const finalConfidencePercent = Number.isFinite(finalConfRaw)
          ? Math.max(50, Math.min(99, Math.round(finalConfRaw)))
          : hasConfirmed
          ? Math.max(91, currentConfidencePercent)
          : currentConfidencePercent;

        const cappedFinalConf = Math.min(89, currentConfidencePercent);
        const safeQaVerdicts = verdicts.map((v) => ({
          ...v,
          confidencePercent: Math.min(89, v.confidencePercent),
          status:
            v.status === 'rejected_ai'
              ? ('rejected_ai' as const)
              : ('user_claimed_needs_docs' as const),
        }));

        res.json({
          sessionStatus: 'resolved',
          aiMessage,
          currentConfidencePercent: cappedFinalConf,
          targetItemType,
          targetItemName,
          targetItemDefinition,
          resolution: {
            detectedRoles: mergedRoles,
            detectedSpecialty,
            detectedTendency,
            detectedSkills: mergedSkills.length > 0 ? mergedSkills : ['تولید محتوای رسانه‌ای'],
            verdicts: safeQaVerdicts,
            finalConfidencePercent: cappedFinalConf,
            requiresHumanApproval: true,
            summary:
              typeof rawRes.summary === 'string' && rawRes.summary.trim()
                ? rawRes.summary.trim().slice(0, 360)
                : aiMessage,
          },
          model: usedModel,
        });
        return;
      }

      // Asking turn: sanitize nextQuestion & options
      const rawNextQ =
        parsed.nextQuestion && typeof parsed.nextQuestion === 'object'
          ? (parsed.nextQuestion as Record<string, unknown>)
          : {};
      const rawOpts = Array.isArray(rawNextQ.options) ? rawNextQ.options : [];
      const sanitizedOptions = rawOpts
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
        .slice(0, 4)
        .map((o, idx) => {
          const rawAction = String(o.claimAction || 'clarify').trim();
          const claimAction: 'confirm_claim' | 'deny_claim' | 'clarify' =
            rawAction === 'confirm_claim' || rawAction === 'deny_claim' ? rawAction : 'clarify';
          return {
            id: typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 40) : `qa-opt-${idx + 1}`,
            label: String(o.label || '').trim().slice(0, 140),
            hint: typeof o.hint === 'string' && o.hint.trim() ? o.hint.trim().slice(0, 160) : undefined,
            claimAction,
          };
        })
        .filter((o) => o.label.length > 0);

      const finalOptions =
        sanitizedOptions.length >= 2
          ? sanitizedOptions
          : [
              {
                id: 'qa-opt-confirm',
                label: `بله، مطابق این تعریف در حوزه «${targetItemName}» فعالیت مستقیم دارم`,
                hint: 'تأیید و ثبت برای بررسی نهایی یا ارسال مستندات در داشبورد',
                claimAction: 'confirm_claim' as const,
              },
              {
                id: 'qa-opt-partial',
                label: 'تنها در برخی مراحل به‌صورت همکار یا پشتیبان مشارکت داشته‌ام',
                hint: 'ادامه بررسی برای تطبیق دقیق‌تر نقش و تخصص',
                claimAction: 'clarify' as const,
              },
              {
                id: 'qa-opt-deny',
                label: `خیر، «${targetItemName}» منطبق با فعالیت اصلی من نیست`,
                hint: 'حذف این عنوان از پیشنهاد احراز',
                claimAction: 'deny_claim' as const,
              },
            ];

      res.json({
        sessionStatus: 'asking',
        aiMessage,
        currentConfidencePercent: Math.min(89, currentConfidencePercent),
        targetItemType,
        targetItemName,
        targetItemDefinition,
        uncertaintyReason:
          typeof parsed.uncertaintyReason === 'string' && parsed.uncertaintyReason.trim()
            ? parsed.uncertaintyReason.trim().slice(0, 260)
            : `اطمینان فعلی هوش مصنوعی (${Math.min(89, currentConfidencePercent)}٪) هنوز به آستانه قطعی ۹۰٪ نرسیده است.`,
        nextQuestion: {
          id:
            typeof rawNextQ.id === 'string' && rawNextQ.id.trim()
              ? rawNextQ.id.trim().slice(0, 48)
              : `qa-q-${cleanTurn + 1}`,
          question:
            typeof rawNextQ.question === 'string' && rawNextQ.question.trim()
              ? rawNextQ.question.trim().slice(0, 240)
              : `میزان مسئولیت و خروجی مستقیم شما در حوزه «${targetItemName}» کدام مورد است؟`,
          multiSelect: Boolean(rawNextQ.multiSelect),
          options: finalOptions,
        },
        model: usedModel,
      });
    } catch (err) {
      sendAiUpstreamError(res, err, 'AI_INTERACTIVE_QA', {
        isNoActiveModel: isNoActiveAiModelError(err),
        isRateLimit: isAiRateLimitError(err),
        isQuota: isQuotaExhaustedError(err),
      });
    }
  });

  return router;
}
