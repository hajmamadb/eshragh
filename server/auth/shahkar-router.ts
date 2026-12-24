import express from 'express';
import { toEnglishDigitsServer } from '../activity/metrics';

function isValidIranianNationalCode(raw: string): boolean {
  const digits = toEnglishDigitsServer(raw).trim();
  if (!/^\d{10}$/.test(digits) || /^(\d)\1{9}$/.test(digits)) return false;
  const sum = digits.slice(0, 9).split('').reduce((total, digit, index) => total + Number(digit) * (10 - index), 0);
  const remainder = sum % 11;
  const check = Number(digits[9]);
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}

function isValidForeignUniqueCode(raw: string): boolean {
  return /^\d{12}$/.test(toEnglishDigitsServer(raw).trim()) && !/^0+$/.test(raw);
}

function isValidMobile(raw: string): boolean {
  return /^09\d{9}$/.test(toEnglishDigitsServer(raw).replace(/\D/g, ''));
}

export function createShahkarRouter(): express.Router {
  const router = express.Router();
  router.post('/verify-shahkar', async (req, res) => {
    try {
      const { nationality, identifier, phone } = req.body as { nationality?: 'iranian' | 'foreign'; identifier?: string; phone?: string };
      if (nationality !== 'iranian' && nationality !== 'foreign') {
        res.status(400).json({ matched: false, code: 'INVALID_NATIONALITY', message: 'ملیت انتخاب‌شده نامعتبر است.' });
        return;
      }
      const normalizedId = toEnglishDigitsServer(identifier || '').trim();
      const normalizedPhone = toEnglishDigitsServer(phone || '').trim();
      if (!/^\d+$/.test(normalizedId)) {
        res.status(400).json({ matched: false, code: 'NON_NUMERIC_IDENTIFIER', message: nationality === 'iranian' ? 'کد ملی باید فقط شامل ارقام عددی باشد.' : 'کد یکتای اتباع باید فقط شامل ارقام عددی باشد.' });
        return;
      }
      if (nationality === 'iranian' ? !isValidIranianNationalCode(normalizedId) : !isValidForeignUniqueCode(normalizedId)) {
        res.status(400).json({ matched: false, code: nationality === 'iranian' ? 'INVALID_NATIONAL_CODE' : 'INVALID_FOREIGN_UNIQUE_CODE', message: nationality === 'iranian' ? 'کد ملی ۱۰ رقمی واردشده از نظر ساختار و رقم کنترلی معتبر نیست.' : 'کد یکتای اتباع باید دقیقاً ۱۲ رقم عددی معتبر باشد.' });
        return;
      }
      if (!isValidMobile(normalizedPhone)) {
        res.status(400).json({ matched: false, code: 'INVALID_MOBILE', message: 'شماره همراه باید دقیقاً ۱۱ رقم عددی و با ۰۹ شروع شود.' });
        return;
      }
      const shahkarUrl = process.env.SHAHKAR_API_URL?.trim();
      const shahkarToken = process.env.SHAHKAR_API_TOKEN?.trim();
      if (shahkarUrl && shahkarToken) {
        const gatewayResponse = await fetch(shahkarUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${shahkarToken}` }, body: JSON.stringify({ serviceNumber: normalizedPhone, identificationNo: normalizedId, identificationType: nationality === 'iranian' ? 0 : 1 }) });
        const gatewayJson = await gatewayResponse.json().catch(() => ({})) as { matched?: boolean; response?: number; trackingId?: string; message?: string };
        if (!gatewayResponse.ok || !(gatewayJson.matched === true || gatewayJson.response === 200)) {
          res.status(422).json({ matched: false, mode: 'live', code: 'SHAHKAR_MISMATCH', message: gatewayJson.message || 'شماره همراه واردشده در سامانه شاهکار به نام مالک این شناسه ثبت نشده است.' });
          return;
        }
        res.json({ matched: true, mode: 'live', trackingId: gatewayJson.trackingId || `SHK-${Date.now().toString().slice(-8)}`, verifiedAt: new Date().toISOString(), message: 'تطبیق مالکیت شماره همراه و شناسه در سامانه شاهکار تأیید شد.' });
        return;
      }
      if (normalizedPhone.endsWith('0000')) {
        res.status(422).json({ matched: false, mode: 'sandbox', code: 'SHAHKAR_MISMATCH', message: 'عدم تطبیق شاهکار: شماره تلفن همراه واردشده متعلق به مالک این کد ملی/کد یکتا نیست.' });
        return;
      }
      res.json({ matched: true, mode: 'sandbox', trackingId: `SHK-DEMO-${Date.now().toString().slice(-6)}`, verifiedAt: new Date().toISOString(), message: 'استعلام تطبیق شاهکار در سرور انجام شد (حالت پیش‌نمایش؛ درگاه رسمی شاهکار متصل نیست).' });
    } catch {
      res.status(502).json({ matched: false, code: 'SHAHKAR_GATEWAY_ERROR', message: 'خطا در برقراری ارتباط با سرویس استعلام شاهکار. لطفاً دوباره تلاش کنید.' });
    }
  });
  return router;
}
