import express from 'express';
import { getBaleBotUrl } from '../bale/client';
import { issueOtpVerifiedSession } from '../auth-sessions';
import { getCoreDatabase } from '../database/core';
import {
  consumeBaleLoginApproval,
  OtpChannelPreference,
  sendOtp,
  SmsServiceError,
  verifyOtp,
} from '../sms/tsms';
import { makeTraceId, reportServerDiagnostic } from '../diagnostics/logger';
import { toEnglishDigitsServer } from '../activity/metrics';

function isValidIranianMobile(raw: string): boolean {
  return /^09\d{9}$/.test(toEnglishDigitsServer(raw).replace(/\D/g, ''));
}

export function createOtpRouter(): express.Router {
  const router = express.Router();

  router.post('/send-otp', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const traceId = makeTraceId(req.get('x-diagnostic-id'));
    const phone = toEnglishDigitsServer(String(req.body?.phone || '')).trim();
    reportServerDiagnostic({ traceId, event: 'server.otp.send.started', context: { route: '/api/auth/send-otp' } });
    if (!isValidIranianMobile(phone)) {
      reportServerDiagnostic({ traceId, event: 'server.otp.send.failed', errorCode: 'INVALID_PHONE', context: { route: '/api/auth/send-otp' } });
      res.status(400).json({ ok: false, message: 'شماره همراه معتبر نیست.' });
      return;
    }
    const rawChannel = String(req.body?.channel || 'both').trim().toLowerCase();
    const channel: OtpChannelPreference = rawChannel === 'sms' || rawChannel === 'bale' ? rawChannel : 'both';
    try {
      const delivery = await sendOtp(phone, channel, traceId);
      reportServerDiagnostic({ traceId, event: 'server.otp.send.succeeded', context: { route: '/api/auth/send-otp', otpChannel: channel, smsResult: delivery.channels.sms, baleResult: delivery.channels.bale } });
      res.json({ ok: true, delivery: delivery.delivery, channels: { sms: delivery.channels.sms, bale: delivery.channels.bale }, botUrl: delivery.botUrl, ...(delivery.baleApprovalToken ? { baleApprovalToken: delivery.baleApprovalToken } : {}) });
    } catch (error) {
      const statusCode = error instanceof SmsServiceError ? error.statusCode : 502;
      reportServerDiagnostic({ traceId, event: 'server.otp.send.failed', httpStatus: statusCode, errorName: error instanceof Error ? error.name : 'UnknownError', errorCode: error instanceof SmsServiceError ? error.diagnosticCode : 'OTP_SEND_FAILED', context: { route: '/api/auth/send-otp', otpChannel: channel } });
      res.status(statusCode).json({ ok: false, message: error instanceof Error ? error.message : 'ارسال کد تأیید انجام نشد.', botUrl: getBaleBotUrl(), ...(error instanceof SmsServiceError && typeof error.retryAfterSeconds === 'number' ? { retryAfterSeconds: error.retryAfterSeconds } : {}) });
    }
  });

  router.post('/verify-otp', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const traceId = makeTraceId(req.get('x-diagnostic-id'));
    const phone = toEnglishDigitsServer(String(req.body?.phone || '')).trim();
    const code = toEnglishDigitsServer(String(req.body?.code || '')).trim();
    reportServerDiagnostic({ traceId, event: 'server.otp.verify.started', context: { route: '/api/auth/verify-otp' } });
    if (!isValidIranianMobile(phone) || !/^\d{6}$/.test(code)) {
      res.status(400).json({ ok: false, message: 'شماره همراه یا کد تأیید معتبر نیست.' });
      return;
    }
    if (!verifyOtp(phone, code)) {
      res.status(400).json({ ok: false, message: 'کد تأیید اشتباه است یا اعتبار آن پایان یافته است.' });
      return;
    }
    issueOtpVerifiedSession(res, phone);
    const profile = getCoreDatabase().getProfileByPhone(phone);
    res.json({ ok: true, profile });
  });

  router.post('/bale-approval/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = req.body?.token;
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      res.status(400).json({ ok: false, message: 'درخواست بررسی ورود معتبر نیست.' });
      return;
    }
    const approval = consumeBaleLoginApproval(token);
    let profile: Record<string, unknown> | null = null;
    if (approval.status === 'approved' && approval.phone) {
      issueOtpVerifiedSession(res, approval.phone);
      profile = getCoreDatabase().getProfileByPhone(approval.phone);
    }
    res.json({ ok: true, status: approval.status, ...(profile ? { profile } : {}) });
  });
  return router;
}
