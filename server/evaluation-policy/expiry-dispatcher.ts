import { getCoreDatabase } from '../database/core';
import { sendBaleInlineCallbackMessage, sendBaleMessage } from '../bale/client';
import { sendPlainNotificationSms } from '../sms/tsms';

export interface ExpiryDispatchRunSummary {
  scannedCount: number;
  dispatchedCount: number;
  channelsEnabled: string[];
  dispatches: Array<{
    itemId: string;
    skillName: string;
    milestoneDays: number;
    remainingDays: number;
    deliveryResults: Record<string, string>;
  }>;
}

let isRunning = false;

export async function runExpiryReminderScan(options?: {
  forceItemId?: string;
}): Promise<ExpiryDispatchRunSummary> {
  const db = getCoreDatabase();
  const settings = db.getExpiryNotificationSettings();
  const enabledChannels: string[] = [];
  if (settings.channels.inApp) enabledChannels.push('in_app');
  if (settings.channels.bale) enabledChannels.push('bale');
  if (settings.channels.sms) enabledChannels.push('sms');
  if (settings.channels.internalTicket) enabledChannels.push('internal_ticket');

  if ((!settings.enabled && !options?.forceItemId) || enabledChannels.length === 0) {
    return {
      scannedCount: 0,
      dispatchedCount: 0,
      channelsEnabled: enabledChannels,
      dispatches: [],
    };
  }

  if (isRunning && !options?.forceItemId) {
    return {
      scannedCount: 0,
      dispatchedCount: 0,
      channelsEnabled: enabledChannels,
      dispatches: [],
    };
  }

  isRunning = true;
  try {
    const rows = db.listActiveEvaluationsForExpiryScan();
    const nowMs = Date.now();
    const sortedMilestones = [...settings.milestoneDays].sort((a, b) => a - b); // ascending: 0, 1, 3, 7, 10
    const dispatches: ExpiryDispatchRunSummary['dispatches'] = [];

    for (const row of rows) {
      const itemId = String(row.item_id || '');
      if (options?.forceItemId && itemId !== options.forceItemId) continue;

      const validUntil = String(row.valid_until || '');
      const validUntilMs = Date.parse(validUntil);
      if (!Number.isFinite(validUntilMs)) continue;

      const remainingDays = Math.max(0, Math.ceil((validUntilMs - nowMs) / 86_400_000));
      // Pick the tightest (smallest) milestone >= remainingDays, or 0 if expired
      let matchedMilestone: number | null = null;
      if (options?.forceItemId) {
        matchedMilestone = remainingDays;
      } else {
        for (const m of sortedMilestones) {
          if (remainingDays <= m) {
            matchedMilestone = m;
            break;
          }
        }
      }

      if (matchedMilestone === null) continue;
      const cycleKey = `${validUntil.slice(0, 10)}_r${Number(row.renewal_count || 0)}`;
      if (
        !options?.forceItemId &&
        db.hasExpiryMilestoneDispatched(itemId, matchedMilestone, cycleKey)
      ) {
        continue;
      }

      const cardId = String(row.card_id || '');
      const userId = String(row.user_id || '');
      const userPhone = String(row.user_phone || '');
      const skillName = String(row.skill_name || 'نقش‌ـ‌مهارت');
      const activityTitle = String(row.activity_title || 'کارت فعالیت');
      const grade = String(row.grade || 'B');
      const validityDays = Number(row.validity_days || 0);

      const base = (settings.baseActionUrl || 'https://masalname.ir/my-page').replace(/\/$/, '');
      const sep = base.includes('?') ? '&' : '?';
      const fullActionUrl = `${base}${sep}renewalItem=${encodeURIComponent(itemId)}${
        cardId ? `&renewalCard=${encodeURIComponent(cardId)}` : ''
      }`;
      let origin = 'https://masalname.ir';
      try {
        origin = new URL(base).origin;
      } catch {
        origin = 'https://masalname.ir';
      }
      const shortCode = db.createOrGetShortLink(fullActionUrl);
      const actionUrl = shortCode ? `${origin}/r/${shortCode}` : fullActionUrl;
      const remainingText =
        remainingDays <= 0
          ? 'اعتبار این نقش‌ـ‌مهارت امروز به پایان رسیده است'
          : `تنها ${remainingDays} روز تا پایان اعتبار باقی مانده است`;

      const message = (settings.messageTemplate || '')
        .replace(/\{skillName\}/g, skillName)
        .replace(/\{activityTitle\}/g, activityTitle)
        .replace(/\{remainingText\}/g, remainingText)
        .replace(/\{remainingDays\}/g, String(remainingDays))
        .replace(/\{actionUrl\}/g, actionUrl);

      const deliveryResults: Record<string, string> = {};

      // 1. In-App Notification & Internal Ticket
      if (settings.channels.inApp || settings.channels.internalTicket) {
        try {
          db.createExpiryNotificationRecord({
            itemId,
            cardId,
            userId,
            userPhone,
            skillName,
            activityTitle,
            grade,
            messageFa: message,
            validityDays,
            remainingDays,
            channels: enabledChannels,
          });
          if (settings.channels.inApp) deliveryResults.in_app = 'sent';
          if (settings.channels.internalTicket) deliveryResults.internal_ticket = 'sent';
        } catch (err) {
          deliveryResults.in_app = `error:${err instanceof Error ? err.message : 'failed'}`;
        }
      }

      // 2. Bale Bot
      if (settings.channels.bale && userPhone) {
        const chatId = db.getBaleChatIdForPhone(userPhone);
        if (chatId) {
          try {
            const callbackData = db.createBaleCallbackIntent({
              phone: userPhone,
              chatId,
              targetPath: `/my-page?renewalCard=${encodeURIComponent(cardId)}&renewalItem=${encodeURIComponent(itemId)}`,
              purpose: 'skill_expiry_reminder',
            });
            if (callbackData) {
              await sendBaleInlineCallbackMessage(
                chatId,
                message,
                'ورود مستقیم و مشاهده در اشراق',
                callbackData
              );
            } else {
              await sendBaleMessage(chatId, message);
            }
            deliveryResults.bale = 'sent';
          } catch (err) {
            deliveryResults.bale = `error:${err instanceof Error ? err.message : 'failed'}`;
          }
        } else {
          deliveryResults.bale = 'not_linked';
        }
      }

      // 3. TSMS SMS
      if (settings.channels.sms && userPhone) {
        try {
          const smsRes = await sendPlainNotificationSms(userPhone, message);
          deliveryResults.sms = smsRes;
        } catch (err) {
          deliveryResults.sms = `error:${err instanceof Error ? err.message : 'failed'}`;
        }
      }

      if (!options?.forceItemId) {
        db.recordExpiryMilestoneDispatch({
          itemId,
          milestoneDays: matchedMilestone,
          cycleKey,
          channels: enabledChannels,
          deliveryResults,
        });
      }

      dispatches.push({
        itemId,
        skillName,
        milestoneDays: matchedMilestone,
        remainingDays,
        deliveryResults,
      });
    }

    return {
      scannedCount: rows.length,
      dispatchedCount: dispatches.length,
      channelsEnabled: enabledChannels,
      dispatches,
    };
  } finally {
    isRunning = false;
  }
}
