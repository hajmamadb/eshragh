export type AppPageKey =
  | 'auth'
  | 'security-setup'
  | 'profile-completion'
  | 'dashboard'
  | 'workspace'
  | 'my-page'
  | 'explore'
  | 'activity'
  | 'direct'
  | 'role-qa'
  | 'group-profile'
  | 'admin';

export type AdminSectionKey =
  | 'verification'
  | 'evaluation'
  | 'users'
  | 'activity-cards'
  | 'gamification'
  | 'role-skills'
  | 'ai-models'
  | 'tsms'
  | 'bale'
  | 'feedback'
  | 'announcements'
  | 'core-settings';

export interface AppPageDefinition {
  pageKey: string;
  code: string;
  routePath: string;
  titleFa: string;
  moduleGroup: 'auth' | 'portal' | 'admin';
  requiresAuth: boolean;
}

export const APP_PAGES_CATALOG: AppPageDefinition[] = [
  {
    pageKey: 'auth',
    code: 'AUTH',
    routePath: '/auth',
    titleFa: 'ورود و ثبت‌نام',
    moduleGroup: 'auth',
    requiresAuth: false,
  },
  {
    pageKey: 'security-setup',
    code: 'SEC_SETUP',
    routePath: '/security-setup',
    titleFa: 'تنظیم امنیت ورود',
    moduleGroup: 'auth',
    requiresAuth: true,
  },
  {
    pageKey: 'profile-completion',
    code: 'PROFILE_COMPLETION',
    routePath: '/profile-completion',
    titleFa: 'تکمیل اطلاعات اولیه',
    moduleGroup: 'auth',
    requiresAuth: true,
  },
  {
    pageKey: 'dashboard',
    code: 'DASH',
    routePath: '/dashboard',
    titleFa: 'داشبورد کاربری',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'workspace',
    code: 'WRKS',
    routePath: '/workspace',
    titleFa: 'میزکار',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'my-page',
    code: 'MYPG',
    routePath: '/my-page',
    titleFa: 'صفحه من',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'explore',
    code: 'EXPL',
    routePath: '/explore',
    titleFa: 'اکسپلور فعالیت‌ها',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'activity',
    code: 'ACTV',
    routePath: '/activity',
    titleFa: 'ثبت فعالیت',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'direct',
    code: 'DIRC',
    routePath: '/direct',
    titleFa: 'پیام‌های دایرکت',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'role-qa',
    code: 'RLQA',
    routePath: '/role-qa',
    titleFa: 'پرسش و پاسخ نقش و تخصص',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'group-profile',
    code: 'GRPP',
    routePath: '/group',
    titleFa: 'پروفایل گروه و تشکل',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'admin-verification',
    code: 'ADM_VER',
    routePath: '/admin/verification',
    titleFa: 'داشبورد مدیریت — میز احراز و ارزیابی',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-evaluation',
    code: 'ADM_EVL',
    routePath: '/admin/evaluation',
    titleFa: 'داشبورد مدیریت — میز ارزیابی و سطح‌بندی مهارت‌ها',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-users',
    code: 'ADM_USR',
    routePath: '/admin/users',
    titleFa: 'داشبورد مدیریت — لیست کاربران',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-activity-cards',
    code: 'ADM_ACT',
    routePath: '/admin/activity-cards',
    titleFa: 'داشبورد مدیریت — کارت‌های فعالیت کاربران',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-gamification',
    code: 'ADM_GAM',
    routePath: '/admin/gamification',
    titleFa: 'داشبورد مدیریت — مدیریت گیمیفیکیشن',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-role-skills',
    code: 'ADM_RLS',
    routePath: '/admin/role-skills',
    titleFa: 'داشبورد مدیریت — جدول نقش-مهارت',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-ai-models',
    code: 'ADM_AIM',
    routePath: '/admin/ai-models',
    titleFa: 'داشبورد مدیریت — مدل‌های هوش مصنوعی',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-tsms',
    code: 'ADM_SMS',
    routePath: '/admin/tsms',
    titleFa: 'داشبورد مدیریت — تنظیمات پیامک TSMS',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-bale',
    code: 'ADM_BAL',
    routePath: '/admin/bale',
    titleFa: 'داشبورد مدیریت — تنظیمات ربات بله',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-feedback',
    code: 'ADM_FBK',
    routePath: '/admin/feedback',
    titleFa: 'داشبورد مدیریت — گزارش اشکال و پیشنهادها',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-announcements',
    code: 'ADM_ANN',
    routePath: '/admin/announcements',
    titleFa: 'داشبورد مدیریت — پیام‌های عمومی',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
  {
    pageKey: 'admin-core-settings',
    code: 'ADM_CFG',
    routePath: '/admin/core-settings',
    titleFa: 'داشبورد مدیریت — تنظیمات اساسی',
    moduleGroup: 'admin',
    requiresAuth: false,
  },
];

export interface ParsedAppRoute {
  page: AppPageKey | null;
  adminSection?: AdminSectionKey;
  roleSkillEntryId?: string;
  groupName?: string;
  exploreUsername?: string;
  directThreadId?: string;
}

const VALID_ADMIN_SECTIONS = new Set<AdminSectionKey>([
  'verification',
  'evaluation',
  'users',
  'activity-cards',
  'gamification',
  'role-skills',
  'ai-models',
  'tsms',
  'bale',
  'feedback',
  'announcements',
  'core-settings',
]);

export function parseAppLocation(loc: {
  pathname: string;
  search: string;
  hash: string;
}): ParsedAppRoute {
  const cleanPath = (loc.pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(loc.search || '');
  const hash = (loc.hash || '').trim().toLowerCase();

  // Backward-compatible hash support (#admin, #admin/feedback, etc.)
  if (hash === '#admin' || hash.startsWith('#admin/')) {
    const sub = hash.slice('#admin/'.length) as AdminSectionKey;
    return {
      page: 'admin',
      adminSection: VALID_ADMIN_SECTIONS.has(sub) ? sub : 'verification',
    };
  }

  const roleSkillEntryPrefix = '/admin/role-skills/';
  if (cleanPath.startsWith(roleSkillEntryPrefix)) {
    const encodedId = cleanPath.slice(roleSkillEntryPrefix.length);
    try {
      return {
        page: 'admin',
        adminSection: 'role-skills',
        roleSkillEntryId: decodeURIComponent(encodedId),
      };
    } catch {
      return { page: 'admin', adminSection: 'role-skills' };
    }
  }

  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    const seg = cleanPath.replace(/^\/admin\/?/, '') as AdminSectionKey;
    return {
      page: 'admin',
      adminSection: VALID_ADMIN_SECTIONS.has(seg) ? seg : 'verification',
    };
  }

  if (cleanPath === '/auth' || cleanPath === '/login') {
    return { page: 'auth' };
  }
  if (cleanPath === '/security-setup') {
    return { page: 'security-setup' };
  }
  if (cleanPath === '/profile-completion') {
    return { page: 'profile-completion' };
  }
  if (cleanPath === '/dashboard') {
    return { page: 'dashboard' };
  }
  if (cleanPath === '/workspace') {
    return { page: 'workspace' };
  }
  if (cleanPath === '/my-page') {
    return { page: 'my-page' };
  }
  if (cleanPath === '/explore') {
    return {
      page: 'explore',
      exploreUsername: params.get('user') || undefined,
    };
  }
  if (cleanPath === '/activity') {
    return { page: 'activity' };
  }
  if (cleanPath === '/direct') {
    return {
      page: 'direct',
      directThreadId: params.get('thread') || undefined,
    };
  }
  if (cleanPath === '/role-qa') {
    return { page: 'role-qa' };
  }
  if (cleanPath.startsWith('/group/')) {
    const encoded = cleanPath.slice('/group/'.length);
    try {
      return {
        page: 'group-profile',
        groupName: decodeURIComponent(encoded),
      };
    } catch {
      return { page: 'group-profile', groupName: encoded };
    }
  }

  return { page: null };
}

export function buildAppRouteUrl(params: {
  page: AppPageKey;
  adminSection?: AdminSectionKey;
  roleSkillEntryId?: string | null;
  groupName?: string | null;
  exploreUsername?: string | null;
  directThreadId?: string | null;
}): string {
  switch (params.page) {
    case 'auth':
      return '/auth';
    case 'security-setup':
      return '/security-setup';
    case 'profile-completion':
      return '/profile-completion';
    case 'dashboard':
      return '/dashboard';
    case 'workspace':
      return '/workspace';
    case 'my-page':
      return '/my-page';
    case 'explore':
      return params.exploreUsername
        ? `/explore?user=${encodeURIComponent(params.exploreUsername)}`
        : '/explore';
    case 'activity':
      return '/activity';
    case 'direct':
      return params.directThreadId
        ? `/direct?thread=${encodeURIComponent(params.directThreadId)}`
        : '/direct';
    case 'role-qa':
      return '/role-qa';
    case 'group-profile':
      return params.groupName
        ? `/group/${encodeURIComponent(params.groupName)}`
        : '/group';
    case 'admin': {
      const sec = params.adminSection && VALID_ADMIN_SECTIONS.has(params.adminSection)
        ? params.adminSection
        : 'verification';
      if (sec === 'role-skills' && params.roleSkillEntryId) {
        return `/admin/role-skills/${encodeURIComponent(params.roleSkillEntryId)}`;
      }
      return `/admin/${sec}`;
    }
    default:
      return '/dashboard';
  }
}

export function getPageMetaForContext(
  page: AppPageKey,
  adminSection?: AdminSectionKey
): AppPageDefinition {
  const key =
    page === 'admin'
      ? `admin-${adminSection || 'verification'}`
      : page;
  return (
    APP_PAGES_CATALOG.find((p) => p.pageKey === key) || {
      pageKey: key,
      code: key.toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 12),
      routePath: buildAppRouteUrl({ page, adminSection }),
      titleFa: 'سامانه اشراق',
      moduleGroup:
        page === 'admin'
          ? 'admin'
          : page === 'auth' ||
            page === 'security-setup' ||
            page === 'profile-completion'
          ? 'auth'
          : 'portal',
      requiresAuth: page !== 'auth' && page !== 'admin',
    }
  );
}
