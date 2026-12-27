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
  | 'points'
  | 'services'
  | 'notifications'
  | 'admin';

export type AdminNavGroupKey =
  | 'dashboard'
  | 'verification-eval'
  | 'users-activities'
  | 'knowledge-skills'
  | 'comms-content'
  | 'settings';

export type AdminSectionKey =
  | 'overview'
  | 'verification'
  | 'evaluation'
  | 'verification-identity'
  | 'verification-ownership'
  | 'verification-roles'
  | 'verification-skills'
  | 'users'
  | 'activity-cards'
  | 'dossiers'
  | 'role-skills'
  | 'gamification'
  | 'announcements'
  | 'hub-services'
  | 'feedback'
  | 'core-settings'
  | 'permissions'
  | 'services'
  | 'ai-models'
  | 'tsms'
  | 'bale';

export interface AdminNavGroupDefinition {
  key: AdminNavGroupKey;
  label: string;
  sections: AdminSectionKey[];
}

export interface AdminSectionMeta {
  key: AdminSectionKey;
  groupKey: AdminNavGroupKey;
  groupLabel: string;
  navLabel: string;
  fullTitle: string;
  subtitle: string;
  routePath: string;
  code: string;
}

export const ADMIN_NAV_GROUPS: AdminNavGroupDefinition[] = [
  {
    key: 'dashboard',
    label: 'داشبورد',
    sections: ['overview'],
  },
  {
    key: 'verification-eval',
    label: 'احراز و ارزیابی',
    sections: [
      'verification',
      'evaluation',
      'verification-identity',
      'verification-ownership',
      'verification-roles',
      'verification-skills',
    ],
  },
  {
    key: 'users-activities',
    label: 'کاربران و فعالیت‌ها',
    sections: ['users', 'activity-cards', 'dossiers'],
  },
  {
    key: 'knowledge-skills',
    label: 'دانش و مهارت',
    sections: ['role-skills', 'gamification'],
  },
  {
    key: 'comms-content',
    label: 'ارتباطات و محتوا',
    sections: ['announcements', 'hub-services', 'feedback'],
  },
  {
    key: 'settings',
    label: 'تنظیمات',
    sections: ['core-settings', 'permissions', 'services'],
  },
];

export const ADMIN_SECTION_META: Record<AdminSectionKey, AdminSectionMeta> = {
  overview: {
    key: 'overview',
    groupKey: 'dashboard',
    groupLabel: 'داشبورد',
    navLabel: 'نمای کلی',
    fullTitle: 'نمای کلی مدیریت',
    subtitle: 'شاخص‌های اصلی سامانه و صف‌های نیازمند اقدام فوری',
    routePath: '/admin',
    code: 'ADM_OVW',
  },
  verification: {
    key: 'verification',
    groupKey: 'verification-eval',
    groupLabel: 'احراز و ارزیابی',
    navLabel: 'میز احراز',
    fullTitle: 'میز احراز هویت و نقش‌ها',
    subtitle: 'بررسی، فیلتر و تعیین وضعیت پرونده‌های احراز در چهار مرحله',
    routePath: '/admin/verification',
    code: 'ADM_VER',
  },
  evaluation: {
    key: 'evaluation',
    groupKey: 'verification-eval',
    groupLabel: 'احراز و ارزیابی',
    navLabel: 'میز ارزیابی',
    fullTitle: 'میز ارزیابی و سطح‌بندی مهارت‌ها',
    subtitle: 'سطح‌بندی مهارت‌های احرازشده (الف · ب · ج · د) و ثبت امتیاز',
    routePath: '/admin/evaluation',
    code: 'ADM_EVL',
  },
  'verification-identity': {
    key: 'verification-identity',
    groupKey: 'verification-eval',
    groupLabel: 'احراز و ارزیابی',
    navLabel: 'صف هویت',
    fullTitle: 'صف احراز هویت',
    subtitle: 'بررسی هویت پایه، تطبیق شاهکار و مدارک هویتی کاربران',
    routePath: '/admin/verification/identity',
    code: 'ADM_VID',
  },
  'verification-ownership': {
    key: 'verification-ownership',
    groupKey: 'verification-eval',
    groupLabel: 'احراز و ارزیابی',
    navLabel: 'صف مالکیت',
    fullTitle: 'صف احراز مالکیت محیط‌ها',
    subtitle: 'بررسی مالکیت کانال‌ها، صفحات، پیام‌رسان‌ها و وب‌سایت‌ها',
    routePath: '/admin/verification/ownership',
    code: 'ADM_VOW',
  },
  'verification-roles': {
    key: 'verification-roles',
    groupKey: 'verification-eval',
    groupLabel: 'احراز و ارزیابی',
    navLabel: 'صف نقش‌ها',
    fullTitle: 'صف احراز نقش‌ها',
    subtitle: 'تأیید و اصلاح نقش‌های رسانه‌ای پیشنهادی کاربران',
    routePath: '/admin/verification/roles',
    code: 'ADM_VRL',
  },
  'verification-skills': {
    key: 'verification-skills',
    groupKey: 'verification-eval',
    groupLabel: 'احراز و ارزیابی',
    navLabel: 'صف مهارت‌ها',
    fullTitle: 'صف احراز مهارت‌ها',
    subtitle: 'بررسی مستندات و تأیید مهارت‌های تخصصی کاربران',
    routePath: '/admin/verification/skills',
    code: 'ADM_VSK',
  },
  users: {
    key: 'users',
    groupKey: 'users-activities',
    groupLabel: 'کاربران و فعالیت‌ها',
    navLabel: 'لیست کاربران',
    fullTitle: 'لیست کاربران',
    subtitle: 'جستجو، فیلتر و مشاهده حساب‌های ثبت‌شده در دیتابیس',
    routePath: '/admin/users',
    code: 'ADM_USR',
  },
  'activity-cards': {
    key: 'activity-cards',
    groupKey: 'users-activities',
    groupLabel: 'کاربران و فعالیت‌ها',
    navLabel: 'کارت‌های فعالیت',
    fullTitle: 'کارت‌های فعالیت کاربران',
    subtitle: 'مدیریت، بررسی و آرشیو کارت‌های فعالیت ثبت‌شده',
    routePath: '/admin/activity-cards',
    code: 'ADM_ACT',
  },
  dossiers: {
    key: 'dossiers',
    groupKey: 'users-activities',
    groupLabel: 'کاربران و فعالیت‌ها',
    navLabel: 'پرونده‌ها',
    fullTitle: 'پروفایل‌ها و پرونده‌های کاربران',
    subtitle: 'نمای تجمیعی پرونده چهارمرحله‌ای هر کنشگر فعال',
    routePath: '/admin/dossiers',
    code: 'ADM_DOS',
  },
  'role-skills': {
    key: 'role-skills',
    groupKey: 'knowledge-skills',
    groupLabel: 'دانش و مهارت',
    navLabel: 'شناسنامه مهارت‌ها',
    fullTitle: 'شناسنامه نقش‌ها و مهارت‌ها',
    subtitle: 'مدیریت درختواره رسمی نقش، تخصص، گرایش و مهارت',
    routePath: '/admin/skills',
    code: 'ADM_RLS',
  },
  gamification: {
    key: 'gamification',
    groupKey: 'knowledge-skills',
    groupLabel: 'دانش و مهارت',
    navLabel: 'مسیرهای رشد',
    fullTitle: 'مسیرهای رشد و گیمیفیکیشن',
    subtitle: 'مدیریت امتیازها، نشان‌ها، مأموریت‌ها و مسیرهای مهارتی',
    routePath: '/admin/gamification',
    code: 'ADM_GAM',
  },
  announcements: {
    key: 'announcements',
    groupKey: 'comms-content',
    groupLabel: 'ارتباطات و محتوا',
    navLabel: 'پیام‌های عمومی',
    fullTitle: 'پیام‌های عمومی و اعلان‌ها',
    subtitle: 'انتشار اطلاعیه‌های هدفمند در سامانه و ربات بله',
    routePath: '/admin/announcements',
    code: 'ADM_ANN',
  },
  'hub-services': {
    key: 'hub-services',
    groupKey: 'comms-content',
    groupLabel: 'ارتباطات و محتوا',
    navLabel: 'خدمات اشراق',
    fullTitle: 'مدیریت خدمات و فضاهای اشراق',
    subtitle: 'ایجاد، ویرایش و مدیریت خدمات، فضاهای کاری و درخواست‌های اعضا',
    routePath: '/admin/hub-services',
    code: 'ADM_HUB',
  },
  feedback: {
    key: 'feedback',
    groupKey: 'comms-content',
    groupLabel: 'ارتباطات و محتوا',
    navLabel: 'گزارش‌ها و پیشنهادها',
    fullTitle: 'گزارش اشکال و پیشنهادها',
    subtitle: 'پیگیری بازخورد کاربران و وضعیت دیتابیس یکپارچه',
    routePath: '/admin/feedback',
    code: 'ADM_FBK',
  },
  'core-settings': {
    key: 'core-settings',
    groupKey: 'settings',
    groupLabel: 'تنظیمات',
    navLabel: 'تنظیمات اساسی',
    fullTitle: 'تنظیمات اساسی سامانه',
    subtitle: 'متون رابط کاربری، قوانین ارزیابی، ضرایب و یادآوری‌ها',
    routePath: '/admin/settings',
    code: 'ADM_CFG',
  },
  permissions: {
    key: 'permissions',
    groupKey: 'settings',
    groupLabel: 'تنظیمات',
    navLabel: 'دسترسی‌ها',
    fullTitle: 'مدیریت دسترسی‌ها و نقش‌های سیستمی',
    subtitle: 'تعیین سطح دسترسی مدیران، کارشناسان و ارزیابان سامانه',
    routePath: '/admin/settings/permissions',
    code: 'ADM_PRM',
  },
  services: {
    key: 'services',
    groupKey: 'settings',
    groupLabel: 'تنظیمات',
    navLabel: 'وضعیت سرویس‌ها',
    fullTitle: 'وضعیت و تنظیمات سرویس‌های بیرونی',
    subtitle: 'مدیریت مدل‌های هوش مصنوعی، پیامک TSMS و ربات بله',
    routePath: '/admin/settings/services',
    code: 'ADM_SRV',
  },
  'ai-models': {
    key: 'ai-models',
    groupKey: 'settings',
    groupLabel: 'تنظیمات',
    navLabel: 'مدل‌های هوش مصنوعی',
    fullTitle: 'مدل‌های هوش مصنوعی',
    subtitle: 'پیکربندی ارائه‌دهندگان و مدل‌های هوش مصنوعی سامانه',
    routePath: '/admin/ai-models',
    code: 'ADM_AIM',
  },
  tsms: {
    key: 'tsms',
    groupKey: 'settings',
    groupLabel: 'تنظیمات',
    navLabel: 'پیامک TSMS',
    fullTitle: 'تنظیمات پیامک TSMS',
    subtitle: 'مدیریت اتصال پیامکی و قالب ارسال کد ورود',
    routePath: '/admin/tsms',
    code: 'ADM_SMS',
  },
  bale: {
    key: 'bale',
    groupKey: 'settings',
    groupLabel: 'تنظیمات',
    navLabel: 'ربات بله',
    fullTitle: 'تنظیمات ربات بله',
    subtitle: 'پیکربندی توکن، وب‌هوک و ارسال اعلان‌ها در پیام‌رسان بله',
    routePath: '/admin/bale',
    code: 'ADM_BAL',
  },
};

export function getAdminSectionMeta(section?: AdminSectionKey): AdminSectionMeta {
  return ADMIN_SECTION_META[section || 'overview'] || ADMIN_SECTION_META.overview;
}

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
    pageKey: 'points',
    code: 'PNTS',
    routePath: '/points',
    titleFa: 'امتیازات من',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'services',
    code: 'SRVS',
    routePath: '/services',
    titleFa: 'خدمات اشراق',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  {
    pageKey: 'notifications',
    code: 'NTFS',
    routePath: '/notifications',
    titleFa: 'اطلاعیه‌ها و پیام‌ها',
    moduleGroup: 'portal',
    requiresAuth: true,
  },
  ...Object.values(ADMIN_SECTION_META).map((meta) => ({
    pageKey: `admin-${meta.key}`,
    code: meta.code,
    routePath: meta.routePath,
    titleFa: `مدیریت — ${meta.fullTitle}`,
    moduleGroup: 'admin' as const,
    requiresAuth: false,
  })),
];

export interface ParsedAppRoute {
  page: AppPageKey | null;
  adminSection?: AdminSectionKey;
  roleSkillEntryId?: string;
  groupName?: string;
  exploreUsername?: string;
  directThreadId?: string;
}

const VALID_ADMIN_SECTIONS = new Set<AdminSectionKey>(
  Object.keys(ADMIN_SECTION_META) as AdminSectionKey[]
);

const ADMIN_PATH_TO_SECTION: Record<string, AdminSectionKey> = {
  '': 'overview',
  overview: 'overview',
  verification: 'verification',
  'verification/identity': 'verification-identity',
  'verification/ownership': 'verification-ownership',
  'verification/roles': 'verification-roles',
  'verification/skills': 'verification-skills',
  evaluation: 'evaluation',
  users: 'users',
  'activity-cards': 'activity-cards',
  dossiers: 'dossiers',
  skills: 'role-skills',
  'role-skills': 'role-skills',
  gamification: 'gamification',
  announcements: 'announcements',
  'hub-services': 'hub-services',
  feedback: 'feedback',
  settings: 'core-settings',
  'core-settings': 'core-settings',
  'settings/permissions': 'permissions',
  permissions: 'permissions',
  'settings/services': 'services',
  services: 'services',
  'ai-models': 'ai-models',
  tsms: 'tsms',
  bale: 'bale',
};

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
    const sub = hash.slice('#admin/'.length);
    return {
      page: 'admin',
      adminSection: ADMIN_PATH_TO_SECTION[sub] || 'overview',
    };
  }

  for (const prefix of ['/admin/skills/', '/admin/role-skills/']) {
    if (cleanPath.startsWith(prefix)) {
      const encodedId = cleanPath.slice(prefix.length);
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
  }

  if (cleanPath === '/admin' || cleanPath.startsWith('/admin/')) {
    const seg = cleanPath.replace(/^\/admin\/?/, '');
    return {
      page: 'admin',
      adminSection: ADMIN_PATH_TO_SECTION[seg] || 'overview',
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
  if (cleanPath === '/points') {
    return { page: 'points' };
  }
  if (cleanPath === '/services') {
    return { page: 'services' };
  }
  if (cleanPath === '/notifications') {
    return { page: 'notifications' };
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
    case 'points':
      return '/points';
    case 'services':
      return '/services';
    case 'notifications':
      return '/notifications';
    case 'group-profile':
      return params.groupName
        ? `/group/${encodeURIComponent(params.groupName)}`
        : '/group';
    case 'admin': {
      const sec =
        params.adminSection && VALID_ADMIN_SECTIONS.has(params.adminSection)
          ? params.adminSection
          : 'overview';
      if (sec === 'role-skills' && params.roleSkillEntryId) {
        return `/admin/skills/${encodeURIComponent(params.roleSkillEntryId)}`;
      }
      return ADMIN_SECTION_META[sec].routePath;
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
      ? `admin-${adminSection || 'overview'}`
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
