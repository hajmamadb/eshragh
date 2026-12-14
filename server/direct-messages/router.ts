import { Router } from 'express';
import type { DirectMessageAttachment } from '../../src/types/direct';
import {
  getMessagingVerifiedPhone,
  revokeAuthenticatedSession,
} from '../auth-sessions';
import { getCoreDatabase } from '../database/core';
import type { EshraghCoreDatabase } from '../database/core';

function isSameOriginRequest(req: import('express').Request): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    const allowedProtocol =
      parsedOrigin.protocol === 'https:' ||
      (process.env.NODE_ENV !== 'production' && parsedOrigin.protocol === 'http:');
    return allowedProtocol && parsedOrigin.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function parseAttachment(value: unknown): DirectMessageAttachment | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const allowedTypes = new Set(['activity_card', 'synergy_invite', 'note_reply']);
  const type = String(input.type || '');
  const title = String(input.title || '').trim();
  const subtitle = input.subtitle === undefined ? undefined : String(input.subtitle).trim();
  const tag = input.tag === undefined ? undefined : String(input.tag).trim();
  if (
    !allowedTypes.has(type) ||
    !title ||
    Array.from(title).length > 160 ||
    (subtitle !== undefined && Array.from(subtitle).length > 300) ||
    (tag !== undefined && Array.from(tag).length > 80)
  ) {
    return null;
  }
  return {
    type: type as DirectMessageAttachment['type'],
    title,
    ...(subtitle ? { subtitle } : {}),
    ...(tag ? { tag } : {}),
  };
}

function sendError(res: import('express').Response, error: unknown): void {
  const message = error instanceof Error ? error.message : 'درخواست پیام‌رسان انجام نشد.';
  const status = /پیدا نشد/.test(message) ? 404 : 400;
  res.status(status).json({ ok: false, message });
}

export function createDirectMessagesRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): Router {
  const router = Router();

  router.post('/session/logout', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ ok: false, message: 'درخواست خروج معتبر نیست.' });
    }
    revokeAuthenticatedSession(req, res, db);
    return res.json({ ok: true });
  });

  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!getMessagingVerifiedPhone(req, db)) {
      res.status(401).json({
        ok: false,
        code: 'AUTHENTICATION_REQUIRED',
        message: 'نشست ورود معتبر برای پیام‌رسان پیدا نشد؛ یک‌بار از حساب خارج شوید و دوباره وارد شوید.',
      });
      return;
    }
    if (['POST', 'DELETE'].includes(req.method) && !isSameOriginRequest(req)) {
      res.status(403).json({ ok: false, message: 'درخواست پیام‌رسان معتبر نیست.' });
      return;
    }
    next();
  });

  router.get('/', (req, res) => {
    const phone = getMessagingVerifiedPhone(req, db);
    if (!phone) {
      res.status(401).json({ ok: false, code: 'AUTHENTICATION_REQUIRED' });
      return;
    }
    const threads = db.listDirectThreads(phone);
    res.json({
      ok: true,
      threads,
      unreadCount: threads.reduce((total, thread) => total + thread.unreadCount, 0),
    });
  });

  router.post('/conversations', (req, res) => {
    const phone = getMessagingVerifiedPhone(req, db);
    if (!phone) {
      res.status(401).json({ ok: false, code: 'AUTHENTICATION_REQUIRED' });
      return;
    }
    const username = String(req.body?.peerUsername || '').trim();
    if (!username || username.length > 80) {
      res.status(400).json({ ok: false, message: 'شناسهٔ کاربری گیرنده معتبر نیست.' });
      return;
    }
    try {
      res.json({ ok: true, thread: db.openDirectConversation(phone, username) });
    } catch (error) {
      sendError(res, error);
    }
  });

  router.post('/:threadId/messages', (req, res) => {
    const phone = getMessagingVerifiedPhone(req, db);
    if (!phone) {
      res.status(401).json({ ok: false, code: 'AUTHENTICATION_REQUIRED' });
      return;
    }
    const threadId = String(req.params.threadId || '');
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const attachment = parseAttachment(req.body?.attachment);
    if (!/^dm-[0-9a-f-]{36}$/i.test(threadId)) {
      res.status(400).json({ ok: false, message: 'شناسهٔ گفت‌وگو معتبر نیست.' });
      return;
    }
    if (attachment === null || Array.from(text).length > 2000 || (!text && !attachment)) {
      res.status(400).json({ ok: false, message: 'متن یا پیوست پیام معتبر نیست.' });
      return;
    }
    if (db.countDirectMessagesSince(phone, Date.now() - 60_000) >= 30) {
      res.status(429).json({
        ok: false,
        code: 'MESSAGE_RATE_LIMIT',
        message: 'تعداد پیام‌های ارسالی در یک دقیقه از حد مجاز بیشتر است.',
      });
      return;
    }
    try {
      res.json({
        ok: true,
        thread: db.createDirectMessage(phone, threadId, text, attachment),
      });
    } catch (error) {
      sendError(res, error);
    }
  });

  router.post('/:threadId/read', (req, res) => {
    const phone = getMessagingVerifiedPhone(req, db);
    if (!phone) {
      res.status(401).json({ ok: false, code: 'AUTHENTICATION_REQUIRED' });
      return;
    }
    const threadId = String(req.params.threadId || '');
    if (!/^dm-[0-9a-f-]{36}$/i.test(threadId)) {
      res.status(400).json({ ok: false, message: 'شناسهٔ گفت‌وگو معتبر نیست.' });
      return;
    }
    res.json({ ok: true, changed: db.markDirectConversationRead(phone, threadId) });
  });

  router.delete('/:threadId', (req, res) => {
    const phone = getMessagingVerifiedPhone(req, db);
    if (!phone) {
      res.status(401).json({ ok: false, code: 'AUTHENTICATION_REQUIRED' });
      return;
    }
    const threadId = String(req.params.threadId || '');
    if (!/^dm-[0-9a-f-]{36}$/i.test(threadId)) {
      res.status(400).json({ ok: false, message: 'شناسهٔ گفت‌وگو معتبر نیست.' });
      return;
    }
    const hidden = db.hideDirectConversation(phone, threadId);
    if (!hidden) {
      res.status(404).json({ ok: false, message: 'گفت‌وگو پیدا نشد.' });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
