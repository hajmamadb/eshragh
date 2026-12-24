import type { Request, RequestHandler } from 'express';
import {
  getAuthenticatedAppPhone,
  getSystemAdminVerifiedPhone,
} from '../auth-sessions';
import { isAuthorizedForServiceSettings } from '../admin/settings-auth';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { sendError } from '../http/response';
import { normalizePhone } from '../../src/lib/validation';
import { toEnglishDigits } from '../../src/lib/normalization';

export type AccessLevel =
  | 'public'
  | 'authenticated_user'
  | 'account_owner_or_admin'
  | 'admin'
  | 'root_admin'
  | 'service_settings_admin';

export interface RouteAccessPolicyEntry {
  routePrefix: string;
  methods: string;
  level: AccessLevel;
  description: string;
}

/**
 * Central access control matrix (default-closed for all unlisted sensitive endpoints).
 */
export const ACCESS_POLICY_MATRIX: readonly RouteAccessPolicyEntry[] = [
  { routePrefix: '/api/health', methods: 'GET', level: 'public', description: 'سلامت سرویس' },
  { routePrefix: '/api/app-version', methods: 'GET', level: 'public', description: 'نسخه اپلیکیشن' },
  { routePrefix: '/r/:code', methods: 'GET', level: 'public', description: 'ریدایرکت لینک کوتاه' },
  { routePrefix: '/api/auth', methods: 'GET/POST', level: 'public', description: 'ورود، OTP، شاهکار و نشست' },
  { routePrefix: '/api/bale', methods: 'GET/POST', level: 'public', description: 'وب‌هوک و لینک عمومی ربات بله' },
  { routePrefix: '/api/catalog', methods: 'GET', level: 'public', description: 'کاتالوگ مرجع عمومی' },
  { routePrefix: '/api/role-skills', methods: 'GET', level: 'public', description: 'کاتالوگ نقش-مهارت عمومی' },
  { routePrefix: '/api/state/public', methods: 'GET', level: 'public', description: 'اکسپلور و گروه‌های عمومی' },
  { routePrefix: '/api/feedback', methods: 'POST', level: 'public', description: 'ارسال گزارش اشکال/پیشنهاد' },
  { routePrefix: '/api/evaluation-policy/ui-content', methods: 'GET', level: 'public', description: 'متون رابط کاربری' },
  { routePrefix: '/api/evaluation-policy/verification-queue-status', methods: 'GET', level: 'public', description: 'وضعیت صف احراز' },
  { routePrefix: '/api/state/account/:scopeKey', methods: 'GET/PATCH', level: 'account_owner_or_admin', description: 'وضعیت حساب کاربری (مالک یا مدیر)' },
  { routePrefix: '/api/state/global', methods: 'GET/PUT', level: 'authenticated_user', description: 'همگام‌سازی سراسری کاربر احرازشده' },
  { routePrefix: '/api/state/notifications', methods: 'GET/POST', level: 'authenticated_user', description: 'اعلان‌های کاربر احرازشده' },
  { routePrefix: '/api/direct-messages', methods: 'ALL', level: 'authenticated_user', description: 'پیام‌های دایرکت' },
  { routePrefix: '/api/role-documents', methods: 'ALL', level: 'authenticated_user', description: 'مدارک نقش و مهارت' },
  { routePrefix: '/api/announcements', methods: 'GET/POST', level: 'authenticated_user', description: 'مشاهده و خواندن پیام‌های عمومی' },
  { routePrefix: '/api/smart-dossier/cases', methods: 'GET/POST', level: 'authenticated_user', description: 'پرونده هوشمند کاربر' },
  { routePrefix: '/api/state/admin', methods: 'ALL', level: 'admin', description: 'داده‌های مدیریتی و فهرست کاربران' },
  { routePrefix: '/api/state/global/admin-reviews', methods: 'PUT', level: 'admin', description: 'ثبت احرازهای مدیریتی' },
  { routePrefix: '/api/state/global/kv', methods: 'PUT', level: 'admin', description: 'تنظیمات سراسری مدیریت' },
  { routePrefix: '/api/feedback', methods: 'GET/PATCH/DELETE', level: 'admin', description: 'مدیریت گزارش‌ها و بازخوردها' },
  { routePrefix: '/api/evaluation-policy/config', methods: 'GET/PUT/POST', level: 'admin', description: 'سیاست‌های ارزیابی امین و توزیع‌گری' },
  { routePrefix: '/api/evaluation-policy/amin-summary', methods: 'GET', level: 'admin', description: 'گزارش سامانه امین ۱۴۰۵' },
  { routePrefix: '/api/evaluation-policy/expiry-settings', methods: 'GET/PUT', level: 'admin', description: 'تنظیمات یادآوری انقضا' },
  { routePrefix: '/api/evaluation-policy/renewal-submissions', methods: 'GET/POST', level: 'admin', description: 'صف تمدیدهای مهارتی' },
  { routePrefix: '/api/smart-dossier/policy', methods: 'PUT/POST', level: 'admin', description: 'ویرایش سیاست پرونده هوشمند' },
  { routePrefix: '/api/smart-dossier/catalog', methods: 'POST/PATCH/DELETE', level: 'admin', description: 'ویرایش کاتالوگ ۳۰۱ مهارت' },
  { routePrefix: '/api/smart-dossier/cases/:id', methods: 'PATCH', level: 'admin', description: 'احراز اولیه و ارزیابی پرونده هوشمند' },
  { routePrefix: '/api/ai-models', methods: 'ALL', level: 'admin', description: 'مدل‌های هوش مصنوعی' },
  { routePrefix: '/api/admin/announcements', methods: 'ALL', level: 'root_admin', description: 'انتشار پیام‌های عمومی (مدیر ریشه)' },
  { routePrefix: '/api/admin/tsms', methods: 'ALL', level: 'service_settings_admin', description: 'تنظیمات پیامک TSMS (fail-closed)' },
  { routePrefix: '/api/admin/bale', methods: 'ALL', level: 'service_settings_admin', description: 'تنظیمات ربات بله (fail-closed)' },
];

export interface CallerIdentity {
  authenticated: boolean;
  phone: string | null;
  isRootAdmin: boolean;
  isAdmin: boolean;
  entityRole: string | null;
}

export function resolveCallerIdentity(
  req: Request,
  db: EshraghCoreDatabase = getCoreDatabase()
): CallerIdentity {
  const phone = getSystemAdminVerifiedPhone(req, db) || getAuthenticatedAppPhone(req, db);
  if (!phone) {
    return {
      authenticated: false,
      phone: null,
      isRootAdmin: false,
      isAdmin: false,
      entityRole: null,
    };
  }
  const isRootAdmin = db.isRootSystemAdminPhone(phone);
  let entityRole: string | null = null;
  try {
    const roles = db.listUserEntityRoles();
    const match = roles.find((r) => r.phone === phone);
    entityRole = match?.entityRole || null;
  } catch {
    entityRole = null;
  }
  const isAdmin =
    isRootAdmin ||
    entityRole === 'developer' ||
    entityRole === 'general_manager' ||
    entityRole === 'official_expert';

  return {
    authenticated: true,
    phone,
    isRootAdmin,
    isAdmin,
    entityRole,
  };
}

export function requireAccess(
  level: AccessLevel,
  getDb: () => EshraghCoreDatabase = getCoreDatabase
): RequestHandler {
  return (req, res, next) => {
    if (level === 'public') {
      next();
      return;
    }

    const db = getDb();

    if (level === 'service_settings_admin') {
      // Fail-closed: requires valid TSMS_ADMIN_TOKEN bearer OR verified root admin session
      if (isAuthorizedForServiceSettings(req)) {
        next();
        return;
      }
      const identity = resolveCallerIdentity(req, db);
      if (identity.authenticated && identity.isRootAdmin) {
        next();
        return;
      }
      sendError(
        res,
        401,
        'SERVICE_AUTH_REQUIRED',
        'نشست مدیر ریشه یا توکن مدیریت سرویس معتبر لازم است.'
      );
      return;
    }

    const identity = resolveCallerIdentity(req, db);
    if (!identity.authenticated) {
      sendError(res, 401, 'AUTH_REQUIRED', 'نشست کاربری معتبر لازم است.');
      return;
    }

    if (level === 'authenticated_user') {
      next();
      return;
    }

    if (level === 'admin') {
      if (!identity.isAdmin) {
        sendError(res, 403, 'ADMIN_REQUIRED', 'دسترسی مدیر یا کارشناس مجاز لازم است.');
        return;
      }
      next();
      return;
    }

    if (level === 'root_admin') {
      if (!identity.isRootAdmin) {
        sendError(res, 403, 'ROOT_ADMIN_REQUIRED', 'دسترسی مدیر ریشه سامانه لازم است.');
        return;
      }
      next();
      return;
    }

    // Default-closed fallback
    sendError(res, 403, 'FORBIDDEN', 'دسترسی مجاز نیست.');
  };
}

const VALID_SCOPE_KEY_PATTERN = /^(phone|foreign|id)_[A-Za-z0-9_-]{3,40}$/;

/**
 * Verifies that the authenticated caller owns the requested `scopeKey`,
 * or holds an authorized admin/root_admin role per ACCESS_POLICY_MATRIX.
 * Caller-supplied phone/identifier hints NEVER bypass ownership.
 */
export function requireAccountOwnership(
  getDb: () => EshraghCoreDatabase = getCoreDatabase
): RequestHandler {
  return (req, res, next) => {
    const db = getDb();
    const identity = resolveCallerIdentity(req, db);
    if (!identity.authenticated || !identity.phone) {
      sendError(res, 401, 'AUTH_REQUIRED', 'نشست کاربری معتبر لازم است.');
      return;
    }

    const rawScope = String(req.params.scopeKey || '').trim();
    const normalizedScope = toEnglishDigits(rawScope);
    if (!normalizedScope || normalizedScope === 'guest' || !VALID_SCOPE_KEY_PATTERN.test(normalizedScope)) {
      sendError(res, 400, 'VALIDATION_ERROR', 'شناسه حساب کاربری (scopeKey) معتبر نیست.');
      return;
    }

    // Authorized admin / root admin can access accounts per access matrix
    if (identity.isRootAdmin || identity.isAdmin) {
      next();
      return;
    }

    const callerPhone = normalizePhone(identity.phone);
    if (normalizedScope.startsWith('phone_')) {
      const scopePhoneDigits = normalizedScope.slice(6).replace(/\D/g, '');
      if (scopePhoneDigits && normalizePhone(scopePhoneDigits) === callerPhone) {
        next();
        return;
      }
      sendError(
        res,
        403,
        'ACCOUNT_OWNERSHIP_REQUIRED',
        'شما فقط مجاز به مشاهده یا ویرایش حساب کاربری خودتان هستید.'
      );
      return;
    }

    // For id_* / foreign_* scopes, verify ownership strictly against the persisted DB record
    const existing = db.getAccountState(normalizedScope);
    if (existing && existing.phone && normalizePhone(existing.phone) === callerPhone) {
      next();
      return;
    }

    sendError(
      res,
      403,
      'ACCOUNT_OWNERSHIP_REQUIRED',
      'شما فقط مجاز به مشاهده یا ویرایش حساب کاربری خودتان هستید.'
    );
  };
}
