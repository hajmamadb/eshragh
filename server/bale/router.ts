import { timingSafeEqual } from 'crypto';
import express, { Request, Response } from 'express';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import {
  answerBaleCallbackQuery,
  sendBaleContactRequest,
  sendBaleInlineUrlMessage,
  sendBaleMessage,
} from './client';
import { getBaleSettingsRepository } from './settings';
import { approveBaleLogin } from '../sms/tsms';
import { reportServerDiagnostic } from '../diagnostics/logger';
import { createTraceId, sanitizeForLog, sendError } from '../http/response';

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function asChatId(value: unknown): string | null {
  if (typeof value === 'string' && /^\d+$/.test(value)) return value;
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) {
    return String(value);
  }
  return null;
}

function normalizeIranianPhone(value: string): string | null {
  const digits = value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/\D/g, '');
  const localPhone = digits.startsWith('0098')
    ? `0${digits.slice(4)}`
    : digits.startsWith('98') && digits.length === 12
      ? `0${digits.slice(2)}`
      : digits;
  return /^09\d{9}$/.test(localPhone) ? localPhone : null;
}

function isValidWebhookSecret(candidate: string): boolean {
  const configured = getBaleSettingsRepository().get().webhookSecret;
  if (!configured || !/^[A-Za-z0-9_-]{32,}$/.test(configured)) return false;
  const expectedBytes = Buffer.from(configured);
  const candidateBytes = Buffer.from(candidate);
  return (
    expectedBytes.length === candidateBytes.length &&
    timingSafeEqual(expectedBytes, candidateBytes)
  );
}

async function handleUpdate(
  body: unknown,
  database: EshraghCoreDatabase
): Promise<void> {
  const update = asRecord(body);
  const callback = asRecord(update?.callback_query);
  if (callback) {
    const callbackId =
      typeof callback.id === 'string' && callback.id.length > 0 && callback.id.length <= 256
        ? callback.id
        : typeof callback.id === 'number' && Number.isSafeInteger(callback.id)
          ? String(callback.id)
          : null;
    const callbackMessage = asRecord(callback.message);
    const callbackChat = asRecord(callbackMessage?.chat);
    const callbackSender = asRecord(callback.from);
    const callbackChatId = asChatId(callbackChat?.id);
    const callbackSenderId = asChatId(callbackSender?.id);
    const callbackData =
      typeof callback.data === 'string' ? callback.data : '';
    const isPrivateChat =
      callbackChat?.type === 'private' ||
      (callbackChat?.type === undefined && callbackSenderId !== null && callbackSenderId === callbackChatId);
    if (callbackId && isPrivateChat && callbackChatId) {
      // 1. On-demand Bale-verified 60s single-use magic link for notifications/announcements
      const openMatch = /^open_esh_([A-Za-z0-9_-]{8,32})$/.exec(callbackData);
      if (openMatch) {
        const minted =
          callbackSenderId === callbackChatId
            ? database.mintOneTimeLinkFromBaleCallback({
                intentId: openMatch[1],
                senderChatId: callbackSenderId,
              })
            : ({ ok: false, reason: 'forbidden' } as const);
        try {
          await answerBaleCallbackQuery(
            callbackId,
            minted.ok
              ? 'لینک یک‌بارمصرف اختصاصی شما آماده شد (معتبر ۶۰ ثانیه).'
              : minted.reason === 'forbidden'
                ? 'این دکمه فقط برای صاحب حساب معتبر است.'
                : 'این درخواست منقضی یا لغو شده است.'
          );
        } catch {
          // Non-blocking
        }
        if (minted.ok) {
          await sendBaleInlineUrlMessage(
            callbackChatId,
            `لینک یک‌بارمصرف و اختصاصی شما برای ورود بدون رمز (فقط برای ۱ بار باز کردن و تا ۶۰ ثانیه معتبر است — آن را برای دیگران نفرستید):\n${minted.shortUrl}`,
            'باز کردن در مرورگر',
            minted.shortUrl
          );
        } else {
          await sendBaleMessage(
            callbackChatId,
            minted.reason === 'forbidden'
              ? 'دسترسی غیرمجاز: این دکمه فقط از حساب بله صاحب پیام قابل استفاده است.'
              : 'مهلت این درخواست پایان یافته یا اتصال ربات بله شما لغو شده است.'
          );
        }
        return;
      }

      // 2. OTP quick login approval button
      const tokenMatch = /^otp_approve_([A-Za-z0-9_-]{43})$/.exec(callbackData);
      const result = tokenMatch && callbackSenderId === callbackChatId
        ? approveBaleLogin(
            tokenMatch[1],
            callbackChatId,
            (phone) => database.getBaleChatId(phone)
          )
        : { accepted: false };
      if (result.traceId) {
        reportServerDiagnostic({
          traceId: result.traceId,
          event: result.accepted
            ? 'server.bale.login_approval.accepted'
            : 'server.bale.login_approval.rejected',
          context: { otpChannel: 'bale' },
        });
      }
      try {
        await answerBaleCallbackQuery(
          callbackId,
          result.accepted
            ? 'ورود تأیید شد. به صفحهٔ ورود برگردید.'
            : 'درخواست ورود معتبر نیست یا منقضی شده است.'
        );
      } catch {
        // Non-blocking: some Bale clients/API versions reject answerCallbackQuery even when callback was valid
      }
      await sendBaleMessage(
        callbackChatId,
        result.accepted
          ? 'تأیید ورود به اشراق با موفقیت انجام شد. اگر صفحهٔ اشراق باز است، آن را باز نگه دارید تا ورود خودکار تکمیل شود.'
          : 'ورود به اشراق ممکن نشد؛ درخواست نامعتبر است یا مهلت آن پایان یافته است. به صفحهٔ ورود برگردید و دوباره درخواست دهید.'
      );
    }
    return;
  }

  const message = asRecord(update?.message);
  const chat = asRecord(message?.chat);
  const sender = asRecord(message?.from);
  if (!message || !chat || !sender || chat.type !== 'private') return;

  const chatId = asChatId(chat.id);
  const senderId = asChatId(sender.id);
  if (!chatId || !senderId || chatId !== senderId) return;

  const text = typeof message.text === 'string' ? message.text.trim() : '';
  if (/^\/id(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(text)) {
    await sendBaleMessage(chatId, `شناسه گفت‌وگوی شما: ${chatId}`);
    return;
  }
  if (/^\/stop(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(text)) {
    database.unlinkBaleChat(chatId);
    await sendBaleMessage(chatId, 'اتصال ربات بله لغو شد.');
    return;
  }

  if (/^\/start(?:@[A-Za-z0-9_]+)?(?:\s|$)/i.test(text)) {
    database.requestBalePhoneShare(chatId);
    await sendBaleContactRequest(chatId);
    return;
  }

  const contact = asRecord(message.contact);
  if (!contact || typeof contact.phone_number !== 'string') return;
  if (asChatId(contact.user_id) !== senderId) {
    await sendBaleMessage(
      chatId,
      'مالکیت این شماره از بله قابل تأیید نیست؛ اتصال انجام نشد. از ارسال کد پیامکی استفاده کنید.'
    );
    return;
  }

  const phone = normalizeIranianPhone(contact.phone_number);
  if (!phone) {
    await sendBaleMessage(chatId, 'شمارهٔ همراه ایران معتبر نیست. دوباره /start را بزنید.');
    return;
  }
  if (!database.linkBaleChat(phone, chatId)) {
    await sendBaleMessage(chatId, 'درخواست اتصال منقضی شده است. دوباره /start را بزنید.');
    return;
  }
  await sendBaleMessage(
    chatId,
    'اتصال انجام شد. از این پس کد ورود به این ربات و از طریق پیامک ارسال می‌شود. برای لغو اتصال /stop را بفرستید.'
  );
}

export function createBaleRouter(database = getCoreDatabase()) {
  const router = express.Router();

  router.post('/webhook/:secret', async (req: Request, res: Response) => {
    const configuredSecret = getBaleSettingsRepository().get().webhookSecret;
    if (!/^[A-Za-z0-9_-]{32,}$/.test(configuredSecret)) {
      sendError(res, 503, 'SERVICE_UNAVAILABLE', 'وب‌هوک بله پیکربندی نشده است.');
      return;
    }
    if (!isValidWebhookSecret(req.params.secret)) {
      sendError(res, 401, 'AUTH_REQUIRED', 'کلید وب‌هوک بله معتبر نیست.');
      return;
    }

    try {
      await handleUpdate(req.body, database);
      res.json({ ok: true });
    } catch (error) {
      const traceId = createTraceId();
      console.error(
        `[BALE_WEBHOOK] traceId=${traceId} error=${sanitizeForLog(
          error instanceof Error ? error.message : 'Unknown error'
        )}`
      );
      sendError(res, 502, 'BAD_GATEWAY', 'پردازش پیام وب‌هوک بله با خطا مواجه شد.', {
        traceId,
      });
    }
  });

  return router;
}
