import express from 'express';
import { isAuthorizedForServiceSettings } from '../admin/settings-auth';
import { getTsmsPublicSettings, updateTsmsSettings } from './tsms';

export function createTsmsAdminRouter(): express.Router {
  const router = express.Router();
  router.use((req, res, next) => {
    if (!isAuthorizedForServiceSettings(req)) {
      res.status(401).json({ message: 'توکن مدیریت TSMS معتبر نیست یا روی سرور تنظیم نشده است.' });
      return;
    }
    next();
  });

  router.get('/', (_req, res) => res.json(getTsmsPublicSettings()));

  router.put('/', (req, res) => {
    const { username, password, sender, otpMessageTemplate } = req.body || {};
    if (
      (username !== undefined && (typeof username !== 'string' || username.length > 120)) ||
      (password !== undefined && (typeof password !== 'string' || password.length > 240)) ||
      (sender !== undefined && (typeof sender !== 'string' || sender.length > 40))
    ) {
      res.status(400).json({ message: 'مقادیر تنظیمات TSMS معتبر نیستند.' });
      return;
    }
    if (
      otpMessageTemplate !== undefined &&
      (typeof otpMessageTemplate !== 'string' ||
        otpMessageTemplate.length > 500 ||
        (otpMessageTemplate.trim() !== '' && !/\{otp\}/i.test(otpMessageTemplate)))
    ) {
      res.status(400).json({
        message: 'متن پیام کد ورود باید حداکثر ۵۰۰ نویسه و شامل عبارت {otp} باشد.',
      });
      return;
    }
    try {
      res.json(updateTsmsSettings({ username, password, sender, otpMessageTemplate }));
    } catch {
      res.status(500).json({ message: 'ذخیره تنظیمات TSMS انجام نشد.' });
    }
  });

  return router;
}
