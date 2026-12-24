import express from 'express';
import { requireAccess } from '../auth/access-matrix';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { sendError, sendInternalError } from '../http/response';
import { isJsonObject } from '../http/validation';
import { getTsmsPublicSettings, updateTsmsSettings } from './tsms';

export function createTsmsAdminRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();
  router.use(requireAccess('service_settings_admin', () => db));

  router.get('/', (_req, res) => res.json({ ok: true, ...getTsmsPublicSettings() }));

  router.put('/', (req, res) => {
    if (!isJsonObject(req.body)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست باید JSON معتبر باشد.');
      return;
    }
    const { username, password, sender, otpMessageTemplate } = req.body;
    if (
      (username !== undefined && (typeof username !== 'string' || username.length > 120)) ||
      (password !== undefined && (typeof password !== 'string' || password.length > 240)) ||
      (sender !== undefined && (typeof sender !== 'string' || sender.length > 40))
    ) {
      sendError(res, 400, 'VALIDATION_ERROR', 'مقادیر تنظیمات TSMS معتبر نیستند.');
      return;
    }
    if (
      otpMessageTemplate !== undefined &&
      (typeof otpMessageTemplate !== 'string' ||
        otpMessageTemplate.length > 500 ||
        (otpMessageTemplate.trim() !== '' && !/\{otp\}/i.test(otpMessageTemplate)))
    ) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'متن پیام کد ورود باید حداکثر ۵۰۰ نویسه و شامل عبارت {otp} باشد.'
      );
      return;
    }
    try {
      res.json({ ok: true, ...updateTsmsSettings({ username, password, sender, otpMessageTemplate }) });
    } catch (err) {
      sendInternalError(res, err, 'ذخیره تنظیمات TSMS انجام نشد.', 'TSMS_ADMIN');
    }
  });

  return router;
}
