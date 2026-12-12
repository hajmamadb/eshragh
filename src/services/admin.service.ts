import { COMMUNITY_EXPLORE_ACTIVITIES } from '../data/explore-activities';
import { getNormalizedMetricsHistory } from '../lib/metrics-history';
import { readStorage, STORAGE_KEYS, writeStorage } from '../lib/storage';
import { createEmptyActivityRecord } from './activity.service';
import { ActivityRecord } from '../types/activity';
import {
  AdminAuditNote,
  AdminReviewStore,
  AdminUserDossier,
  AdminVerificationItem,
  AdminVerificationStage,
  AdminVerificationStatus,
} from '../types/admin';
import { UserProfile } from '../types/user';

const STAGE_LABELS: Record<AdminVerificationStage, string> = {
  identity: 'احراز هویت',
  ownership: 'احراز مالکیت',
  roles: 'احراز نقش‌ها',
  skills: 'احراز مهارت‌ها',
};

const STATUS_LABELS: Record<AdminVerificationStatus, string> = {
  verified: 'احراز شده',
  pending: 'در انتظار احراز',
  unverified: 'عدم احراز',
  rejected: 'رد شده',
};

export function getAdminStageLabel(stage: AdminVerificationStage): string {
  return STAGE_LABELS[stage];
}

export function getAdminStatusLabel(status: AdminVerificationStatus): string {
  return STATUS_LABELS[status];
}

export function loadAdminReviewStore(): AdminReviewStore {
  return readStorage<AdminReviewStore>(STORAGE_KEYS.ADMIN_REVIEWS, {});
}

export function saveAdminReviewStore(store: AdminReviewStore): void {
  writeStorage(STORAGE_KEYS.ADMIN_REVIEWS, store);
}

export function getQuickNoteTemplates(
  stage: AdminVerificationStage,
  status: AdminVerificationStatus
): string[] {
  if (stage === 'identity') {
    if (status === 'verified') {
      return [
        'تطبیق کد ملی و شماره همراه در سامانه شاهکار تأیید شد.',
        'مدارک هویتی و اطلاعات تحصیلی بررسی و تأیید گردید.',
      ];
    }
    if (status === 'unverified') {
      return [
        'عدم تطابق موقت در استعلام شاهکار؛ نیاز به ارسال مدرک مکمل.',
        'اطلاعات تحصیلی حوزوی/دانشگاهی ناقص است.',
      ];
    }
    if (status === 'rejected') {
      return [
        'مغایرت جدی در کد ملی و مالکیت سیم‌کارت؛ درخواست رد شد.',
        'اطلاعات هویتی واردشده نامعتبر است.',
      ];
    }
    return ['در صف بررسی کارشناس احراز هویت قرار گرفت.'];
  }

  if (stage === 'ownership') {
    if (status === 'verified') {
      return [
        'کد احراز در بیوگرافی کانال/صفحه رؤیت و مالکیت تأیید شد.',
        'تگ متا در وب‌سایت بررسی و مالکیت دامنه احراز گردید.',
      ];
    }
    if (status === 'unverified') {
      return [
        'کد احراز در توضیحات کانال یافت نشد؛ مجدداً بررسی شود.',
        'صفحه در حالت خصوصی است و امکان راستی‌آزمایی مالکیت فراهم نبود.',
      ];
    }
    if (status === 'rejected') {
      return [
        'رسانه معرفی‌شده متعلق به شخص/نهاد دیگر است و رد شد.',
        'نشانی ارسال‌شده فاقد فعالیت معتبر یا نامرتبط با کاربر است.',
      ];
    }
    return ['منتظر درج کد احراز توسط کاربر و بررسی مجدد کارشناس.'];
  }

  if (stage === 'roles') {
    if (status === 'verified') {
      return [
        'شواهد تولیدات و نقش اجرایی با بانک رسمی نقش‌های اشراق منطبق است.',
        'سابقه و جایگاه کاربر در این نقش به تأیید کارشناس رسید.',
      ];
    }
    if (status === 'unverified') {
      return [
        'شواهد فعلی برای تثبیت قطعی این نقش کافی نیست؛ مستندات تکمیلی لازم است.',
        'مرز نقش انتخابی با فعالیت‌های ثبت‌شده ابهام دارد.',
      ];
    }
    if (status === 'rejected') {
      return [
        'فعالیت ثبت‌شده با تعریف رسمی این نقش در سامانه همخوانی ندارد.',
        'مدعیات نقش با آثار ارائه‌شده منطبق نبود و رد شد.',
      ];
    }
    return ['ارجاع‌شده به کارشناس تخصصی برای تطبیق نقش.'];
  }

  // skills
  if (status === 'verified') {
    return [
      'نمونه‌کارهای ارائه‌شده کیفیت و تسلط مهارتی را تأیید می‌کند.',
      'مستندات مهارتی بررسی و گواهی احراز صادر شد.',
    ];
  }
  if (status === 'unverified') {
    return [
      'نمونه‌کار مستقیم برای این مهارت پیوست نشده است؛ درخواست ارسال اثر ثبت شد.',
      'کیفیت شواهد برای احراز قطعی مهارت ناکافی است.',
    ];
  }
  if (status === 'rejected') {
    return [
      'آثار ارسال‌شده منتسب به کاربر نبود و مهارت رد شد.',
      'مهارت ادعایی با محتوای منتشرشده همخوانی ندارد.',
    ];
  }
  return ['در انتظار ارزیابی نمونه‌کار توسط کارشناس فنی.'];
}

interface CommunityIdentitySeed {
  phone: string;
  nationalCode: string;
  education: string;
  shahkarMatched: boolean;
  shahkarTrackingId?: string;
  identityStatus: AdminVerificationStatus;
  identityNote: string;
  submittedAt: string;
}

const COMMUNITY_IDENTITY_SEEDS: CommunityIdentitySeed[] = [
  {
    phone: '09123487612',
    nationalCode: '0384129504',
    education: 'حوزوی · پایه ۹ (سطح دو)',
    shahkarMatched: true,
    shahkarTrackingId: 'SHK-1405-88241',
    identityStatus: 'verified',
    identityNote: 'تطبیق شاهکار و استعلام مرکز خدمات حوزه با موفقیت تأیید شد.',
    submittedAt: '2026-12-08T09:15:00.000Z',
  },
  {
    phone: '09132104893',
    nationalCode: '1289451023',
    education: 'کارشناسی ارشد ارتباط تصویری',
    shahkarMatched: true,
    shahkarTrackingId: 'SHK-1405-88309',
    identityStatus: 'verified',
    identityNote: 'کد ملی و شماره همراه منطبق است.',
    submittedAt: '2026-12-08T11:40:00.000Z',
  },
  {
    phone: '09155091247',
    nationalCode: '0941287731',
    education: 'کارشناسی کارگردانی مستند',
    shahkarMatched: false,
    identityStatus: 'pending',
    identityNote: 'در انتظار تکمیل استعلام سیستمی شاهکار.',
    submittedAt: '2026-12-09T07:20:00.000Z',
  },
  {
    phone: '09198204155',
    nationalCode: '0021459830',
    education: 'کارشناسی ارشد مهندسی نرم‌افزار',
    shahkarMatched: true,
    shahkarTrackingId: 'SHK-1405-88512',
    identityStatus: 'verified',
    identityNote: 'هویت و شماره تماس رسمی تأیید شد.',
    submittedAt: '2026-12-09T10:05:00.000Z',
  },
  {
    phone: '09173048219',
    nationalCode: '2291048852',
    education: 'حوزوی · سطح سه خانواده و تربیت',
    shahkarMatched: false,
    identityStatus: 'unverified',
    identityNote: 'شماره همراه ثبت‌شده به نام بستگان است؛ نیاز به اصلاح یا احراز تکمیلی.',
    submittedAt: '2026-12-09T13:10:00.000Z',
  },
  {
    phone: '09114029561',
    nationalCode: '2064819207',
    education: 'کارشناسی مدیریت فرهنگی',
    shahkarMatched: false,
    identityStatus: 'rejected',
    identityNote: 'کد ملی واردشده با نام و نام خانوادگی ثبتی مطابقت ندارد.',
    submittedAt: '2026-12-09T16:30:00.000Z',
  },
];

function applyOverride(
  item: AdminVerificationItem,
  store: AdminReviewStore
): AdminVerificationItem {
  const override = store[item.id];
  if (!override) return item;
  return {
    ...item,
    status: override.status,
    latestNote: override.latestNote,
    notesHistory: override.notesHistory,
    updatedAt: override.updatedAt,
  };
}

function createInitialAuditNote(
  id: string,
  status: AdminVerificationStatus,
  note: string,
  createdAt: string,
  author = 'کارشناس سامانه'
): AdminAuditNote[] {
  if (!note.trim()) return [];
  return [
    {
      id: `note-init-${id}`,
      author,
      note,
      toStatus: status,
      createdAt,
    },
  ];
}

export interface DbUserActivityPair {
  scopeKey: string;
  profile: UserProfile;
  activity: ActivityRecord | null;
}

function buildLiveUserDossier(
  user: UserProfile,
  userActivity: ActivityRecord,
  overrides: AdminReviewStore,
  isCurrentSessionUser: boolean
): AdminUserDossier {
  const fullName =
    `${user.firstName} ${user.lastName}`.trim() || 'کنشگر اشراق';
  const initials =
    `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim() || 'ا';
  const education =
    user.seminaryStatus === 'seminary'
      ? [user.seminaryLevel, user.seminaryDegreeStatus]
          .filter(Boolean)
          .join(' · ') || 'حوزوی'
      : [user.nonSeminaryEducation, user.alternativeCertificate]
          .filter(Boolean)
          .join(' · ') || 'غیرحوزوی';
  const cards = Array.isArray(userActivity.profileCards) ? userActivity.profileCards : [];
  const submittedAt =
    cards[0]?.createdAt ||
    userActivity.updatedAt ||
    user.createdAt ||
    new Date().toISOString();
  const primaryCardTitle = cards[0]?.title || 'پروفایل کاربری ثبت‌شده در دیتابیس';

  const items: AdminVerificationItem[] = [];

  // Identity row
  const idStatus: AdminVerificationStatus = user.shahkarVerified
    ? 'verified'
    : 'pending';
  const idNote = user.shahkarVerified
    ? 'استعلام شاهکار به‌صورت خودکار تأیید شده است.'
    : 'در انتظار بررسی و تأیید اطلاعات هویتی توسط کارشناس.';
  const identityItem: AdminVerificationItem = {
    id: `live-identity-${user.id}`,
    userId: user.id,
    userFullName: fullName,
    userUsername: user.phone,
    userInitials: initials,
    userProvince: user.province || 'ثبت نشده',
    userPhone: user.phone,
    userNationalCode: user.identifierValue || 'ثبت نشده',
    activityTitle: primaryCardTitle,
    stage: 'identity',
    title:
      user.nationality === 'foreign'
        ? 'احراز هویت اتباع (کد یکتا و سیم‌کارت)'
        : 'احراز هویت حقیقی (کد ملی و شاهکار)',
    subtitle: `${user.province || 'استان ثبت نشده'} · ${education}`,
    status: idStatus,
    latestNote: idNote,
    notesHistory: createInitialAuditNote(
      `live-identity-${user.id}`,
      idStatus,
      idNote,
      submittedAt
    ),
    submittedAt,
    updatedAt: user.updatedAt || submittedAt,
    isLiveCurrentUser: isCurrentSessionUser,
    evidence: {
      nationalCode: user.identifierValue,
      phone: user.phone,
      province: user.province,
      education,
      shahkarMatched: Boolean(user.shahkarVerified),
      shahkarTrackingId: user.shahkarTrackingId,
      activityTitle: primaryCardTitle,
    },
  };
  items.push(applyOverride(identityItem, overrides));

  // Ownership, Roles, Skills from registered cards
  const seenRoles = new Set<string>();
  const seenSkills = new Set<string>();

  for (const card of cards) {
    for (const env of card.environments || []) {
      const envStatus: AdminVerificationStatus =
        env.verificationStatus === 'verified' ? 'verified' : 'pending';
      const envNote =
        env.verificationStatus === 'verified'
          ? 'مالکیت محیط توسط سامانه احراز شده است.'
          : 'در انتظار راستی‌آزمایی کد احراز در محیط فعالیت.';
      const envItem: AdminVerificationItem = {
        id: `live-env-${env.id}`,
        userId: user.id,
        userFullName: fullName,
        userUsername: user.phone,
        userInitials: initials,
        userProvince: user.province || 'ثبت نشده',
        userPhone: user.phone,
        userNationalCode: user.identifierValue || 'ثبت نشده',
        activityTitle: card.title,
        stage: 'ownership',
        title: env.title,
        subtitle: `${env.platformLabel} · ${env.handleOrDomain}`,
        status: envStatus,
        latestNote: envNote,
        notesHistory: createInitialAuditNote(
          `live-env-${env.id}`,
          envStatus,
          envNote,
          card.createdAt
        ),
        submittedAt: card.createdAt,
        updatedAt: env.verifiedAt || card.updatedAt,
        isLiveCurrentUser: isCurrentSessionUser,
        evidence: {
          platform: env.platform,
          platformLabel: env.platformLabel,
          url: env.url,
          handleOrDomain: env.handleOrDomain,
          verificationCode: env.verificationCode,
          verificationMethodLabel:
            env.verificationMethod === 'bio_code'
              ? 'درج کد در بیوگرافی'
              : env.verificationMethod === 'meta_tag'
              ? 'تگ متای وب‌سایت'
              : 'احراز دستی / کد تأیید',
          membersCount: env.metrics?.membersCount || card.channelMetrics?.membersCount,
          avgViews:
            env.metrics?.avgViewsLast30Posts ||
            card.channelMetrics?.avgViewsLast30Posts,
          weeklyPosts:
            env.metrics?.avgPostsLastWeek || card.channelMetrics?.avgPostsLastWeek,
          metricsHistory: getNormalizedMetricsHistory(
            env.metrics || card.channelMetrics,
            env.id
          ),
          activityTitle: card.title,
        },
      };
      items.push(applyOverride(envItem, overrides));
    }

    const rolesList =
      card.detectedRoles && card.detectedRoles.length > 0
        ? card.detectedRoles
        : [card.detectedRole].filter(Boolean);
    for (const roleName of rolesList) {
      const key = roleName.trim();
      if (!key || seenRoles.has(key)) continue;
      seenRoles.add(key);

      const verdict = (card.roleSkillVerdicts || []).find(
        (v) => v.itemType === 'role' && v.name === key
      );
      const roleStatus: AdminVerificationStatus =
        verdict?.status === 'confirmed_ai'
          ? 'pending'
          : verdict?.status === 'user_claimed_needs_docs'
          ? 'unverified'
          : verdict?.status === 'rejected_ai'
          ? 'rejected'
          : 'pending';
      const roleNote =
        verdict?.reasoning ||
        'تشخیص اولیه هوش مصنوعی انجام شده و منتظر تأیید نهایی کارشناس است.';
      const roleItem: AdminVerificationItem = {
        id: `live-role-${card.id}-${key}`,
        userId: user.id,
        userFullName: fullName,
        userUsername: user.phone,
        userInitials: initials,
        userProvince: user.province || 'ثبت نشده',
        userPhone: user.phone,
        userNationalCode: user.identifierValue || 'ثبت نشده',
        activityTitle: card.title,
        stage: 'roles',
        title: key,
        subtitle:
          [card.detectedSpecialty, card.detectedTendency]
            .filter(Boolean)
            .join(' · ') || card.title,
        status: roleStatus,
        latestNote: roleNote,
        notesHistory: createInitialAuditNote(
          `live-role-${card.id}-${key}`,
          roleStatus,
          roleNote,
          card.createdAt
        ),
        submittedAt: card.createdAt,
        updatedAt: card.updatedAt,
        isLiveCurrentUser: isCurrentSessionUser,
        evidence: {
          roleHierarchy: [key, card.detectedSpecialty, card.detectedTendency]
            .filter(Boolean)
            .join(' ← '),
          aiConfidencePercent: verdict?.confidencePercent || card.aiConfidencePercent,
          aiReasoning: verdict?.reasoning || card.aiReasoning,
          documentName: verdict?.submittedDocumentName,
          documentUrl: verdict?.submittedDocumentUrl,
          activityTitle: card.title,
        },
      };
      items.push(applyOverride(roleItem, overrides));
    }

    for (const skillName of card.detectedSkills || []) {
      const key = skillName.trim();
      if (!key || seenSkills.has(key)) continue;
      seenSkills.add(key);

      const verdict = (card.roleSkillVerdicts || []).find(
        (v) => v.itemType === 'skill' && v.name === key
      );
      const skillStatus: AdminVerificationStatus =
        verdict?.status === 'user_claimed_needs_docs'
          ? 'unverified'
          : verdict?.status === 'rejected_ai'
          ? 'rejected'
          : 'pending';
      const skillNote =
        verdict?.reasoning || 'مهارت استخراج‌شده از فعالیت کاربر در نوبت ارزیابی.';
      const skillItem: AdminVerificationItem = {
        id: `live-skill-${card.id}-${key}`,
        userId: user.id,
        userFullName: fullName,
        userUsername: user.phone,
        userInitials: initials,
        userProvince: user.province || 'ثبت نشده',
        userPhone: user.phone,
        userNationalCode: user.identifierValue || 'ثبت نشده',
        activityTitle: card.title,
        stage: 'skills',
        title: key,
        subtitle: `مستخرج از فعالیت «${card.title}»`,
        status: skillStatus,
        latestNote: skillNote,
        notesHistory: createInitialAuditNote(
          `live-skill-${card.id}-${key}`,
          skillStatus,
          skillNote,
          card.createdAt
        ),
        submittedAt: card.createdAt,
        updatedAt: card.updatedAt,
        isLiveCurrentUser: isCurrentSessionUser,
        evidence: {
          aiConfidencePercent: verdict?.confidencePercent || card.aiConfidencePercent,
          aiReasoning: verdict?.reasoning || card.summary,
          documentName:
            verdict?.submittedDocumentName || card.mediaAttachments?.[0]?.name,
          documentUrl: verdict?.submittedDocumentUrl || card.environments?.[0]?.url,
          activityTitle: card.title,
        },
      };
      items.push(applyOverride(skillItem, overrides));
    }
  }

  return {
    userId: user.id,
    fullName,
    username: user.phone,
    initials,
    province: user.province || 'ثبت نشده',
    phone: user.phone,
    nationalCode: user.identifierValue || 'ثبت نشده',
    education,
    groupName: isCurrentSessionUser
      ? 'حساب فعال فعلی (زنده)'
      : 'ثبت‌شده در دیتابیس مرکزی',
    activitiesCount: cards.length,
    submittedAt,
    isLiveCurrentUser: isCurrentSessionUser,
    items,
  };
}

export function buildAdminDossiers(
  currentUser: UserProfile | null,
  currentUserActivity: ActivityRecord,
  overrides: AdminReviewStore,
  dbUsers: DbUserActivityPair[] = []
): AdminUserDossier[] {
  const dossiers: AdminUserDossier[] = [];
  const seenPhones = new Set<string>();
  const seenUserIds = new Set<string>();

  // 1. Include current logged-in user (even if they haven't registered a card yet, identity is verifiable)
  if (currentUser) {
    seenUserIds.add(currentUser.id);
    if (currentUser.phone) seenPhones.add(currentUser.phone.trim());
    dossiers.push(
      buildLiveUserDossier(currentUser, currentUserActivity, overrides, true)
    );
  }

  // 2. Include all other real users stored in server SQLite database
  for (const entry of dbUsers) {
    if (!entry?.profile?.id) continue;
    const phoneKey = String(entry.profile.phone || '').trim();
    if (seenUserIds.has(entry.profile.id) || (phoneKey && seenPhones.has(phoneKey))) {
      continue;
    }
    seenUserIds.add(entry.profile.id);
    if (phoneKey) seenPhones.add(phoneKey);
    const fallbackActivity: ActivityRecord = entry.activity || {
      ...createEmptyActivityRecord(),
      updatedAt: entry.profile.updatedAt || new Date().toISOString(),
    };
    dossiers.push(
      buildLiveUserDossier(entry.profile, fallbackActivity, overrides, false)
    );
  }

  // 2. Active registered users from community catalog
  COMMUNITY_EXPLORE_ACTIVITIES.forEach((entry, index) => {
    const seed = COMMUNITY_IDENTITY_SEEDS[index % COMMUNITY_IDENTITY_SEEDS.length];
    const userId = `usr-comm-${entry.id}`;
    const card = entry.card;
    const items: AdminVerificationItem[] = [];

    // Identity row
    const identityItem: AdminVerificationItem = {
      id: `${userId}-identity`,
      userId,
      userFullName: entry.ownerFullName,
      userUsername: entry.ownerUsername,
      userInitials: entry.ownerInitials,
      userProvince: entry.ownerProvince,
      userPhone: seed.phone,
      userNationalCode: seed.nationalCode,
      activityTitle: card.title,
      stage: 'identity',
      title: 'احراز هویت حقیقی (کد ملی و شاهکار)',
      subtitle: `${entry.ownerProvince} · ${seed.education}`,
      status: seed.identityStatus,
      latestNote: seed.identityNote,
      notesHistory: createInitialAuditNote(
        `${userId}-identity`,
        seed.identityStatus,
        seed.identityNote,
        seed.submittedAt,
        seed.identityStatus === 'pending' ? 'سامانه شاهکار' : 'کارشناس احراز هویت'
      ),
      submittedAt: seed.submittedAt,
      updatedAt: seed.submittedAt,
      evidence: {
        nationalCode: seed.nationalCode,
        phone: seed.phone,
        province: entry.ownerProvince,
        education: seed.education,
        shahkarMatched: seed.shahkarMatched,
        shahkarTrackingId: seed.shahkarTrackingId,
        activityTitle: card.title,
      },
    };
    items.push(applyOverride(identityItem, overrides));

    // Ownership rows (Environments)
    card.environments.forEach((env, envIdx) => {
      let defaultStatus: AdminVerificationStatus = 'pending';
      let defaultNote = 'کد احراز ارسال شده؛ در انتظار بررسی بیوگرافی توسط کارشناس.';

      if (index === 0 && envIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'کد احراز در بیوگرافی کانال ایتا رؤیت و مالکیت تأیید شد.';
      } else if (index === 0 && envIdx === 1) {
        defaultStatus = 'pending';
        defaultNote = 'در انتظار تأیید مالکیت صفحه اینستاگرام از طریق دایرکت یا بیو.';
      } else if (index === 1 && envIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'مالکیت کانال ایتا با استعلام مستقیم ادمین تأیید گردید.';
      } else if (index === 2 && envIdx === 0) {
        defaultStatus = 'unverified';
        defaultNote = 'کد احراز هنوز در توضیحات کانال قرار نگرفته است؛ پیام یادآوری ارسال شد.';
      } else if (index === 3 && envIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'تگ متای وب‌سایت بررسی و مالکیت دامنه تأیید شد.';
      } else if (index === 4 && envIdx === 0) {
        defaultStatus = 'pending';
        defaultNote = 'نیازمند بررسی ادمین اصلی کانال خانواده.';
      } else if (index === 5 && envIdx === 0) {
        defaultStatus = 'rejected';
        defaultNote = 'لینک معرفی‌شده به کانال عمومی نامرتبط با کاربر اشاره دارد.';
      } else if (env.verificationStatus === 'verified') {
        defaultStatus = 'verified';
        defaultNote = 'کد احراز مالکیت محیط با موفقیت تأیید شد.';
      }

      const envItem: AdminVerificationItem = {
        id: `${userId}-own-${env.id}`,
        userId,
        userFullName: entry.ownerFullName,
        userUsername: entry.ownerUsername,
        userInitials: entry.ownerInitials,
        userProvince: entry.ownerProvince,
        userPhone: seed.phone,
        userNationalCode: seed.nationalCode,
        activityTitle: card.title,
        stage: 'ownership',
        title: env.title,
        subtitle: `${env.platformLabel} · ${env.handleOrDomain}`,
        status: defaultStatus,
        latestNote: defaultNote,
        notesHistory: createInitialAuditNote(
          `${userId}-own-${env.id}`,
          defaultStatus,
          defaultNote,
          env.verifiedAt || seed.submittedAt,
          'کارشناس رسانه‌های نوین'
        ),
        submittedAt: card.createdAt,
        updatedAt: env.verifiedAt || card.updatedAt,
        evidence: {
          platform: env.platform,
          platformLabel: env.platformLabel,
          url: env.url,
          handleOrDomain: env.handleOrDomain,
          verificationCode: env.verificationCode,
          verificationMethodLabel:
            env.verificationMethod === 'bio_code'
              ? 'درج کد در بیوگرافی'
              : env.verificationMethod === 'meta_tag'
              ? 'تگ متای دامنه'
              : 'ارسال پیام به بازو / ربات احراز',
          membersCount: env.metrics?.membersCount || card.channelMetrics?.membersCount,
          avgViews:
            env.metrics?.avgViewsLast30Posts || card.channelMetrics?.avgViewsLast30Posts,
          weeklyPosts:
            env.metrics?.avgPostsLastWeek || card.channelMetrics?.avgPostsLastWeek,
          metricsHistory: getNormalizedMetricsHistory(
            env.metrics || card.channelMetrics,
            env.id
          ),
          activityTitle: card.title,
        },
      };
      items.push(applyOverride(envItem, overrides));
    });

    // Role rows
    const rolesList =
      card.detectedRoles && card.detectedRoles.length > 0
        ? card.detectedRoles
        : [card.detectedRole];
    rolesList.slice(0, 3).forEach((roleName, roleIdx) => {
      let defaultStatus: AdminVerificationStatus = 'pending';
      let defaultNote = 'بررسی انطباق نقش با شرح فعالیت و خروجی‌های ثبت‌شده.';

      if (index === 0 && roleIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'آثار منتشرشده در ایتا به وضوح نقش اصلی تولید محتوای دینی را تأیید می‌کند.';
      } else if (index === 0 && roleIdx === 1) {
        defaultStatus = 'verified';
        defaultNote = 'سابقه پاسخگویی مستند به شبهات دانشجویی احراز شد.';
      } else if (index === 0 && roleIdx === 2) {
        defaultStatus = 'unverified';
        defaultNote = 'برای نقش مدرس و پژوهشگر نیاز به ارسال گواهی یا سرفصل دوره آموزشی است.';
      } else if (index === 1 && roleIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'نمونه‌کارهای گرافیک مناسبتی و هویت بصری تأیید شد.';
      } else if (index === 1 && roleIdx === 1) {
        defaultStatus = 'pending';
        defaultNote = 'در انتظار بررسی ۲ نمونه موشن‌گرافیک ارسالی.';
      } else if (index === 2 && roleIdx === 0) {
        defaultStatus = 'pending';
        defaultNote = 'در صف ارزیابی تخصصی هیئت رسانه‌ای.';
      } else if (index === 3 && roleIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'سامانه وب و ابزارهای فنی تولیدشده بررسی و تأیید گردید.';
      } else if (index === 4 && roleIdx === 1) {
        defaultStatus = 'unverified';
        defaultNote = 'مستندات برگزاری کارگاه حضوری هنوز بارگذاری نشده است.';
      } else if (index === 5 && roleIdx === 0) {
        defaultStatus = 'rejected';
        defaultNote = 'محتوای ارائه‌شده فاقد شاخص‌های مصوب این نقش در بانک رسمی اشراق است.';
      }

      const roleItem: AdminVerificationItem = {
        id: `${userId}-role-${roleIdx}`,
        userId,
        userFullName: entry.ownerFullName,
        userUsername: entry.ownerUsername,
        userInitials: entry.ownerInitials,
        userProvince: entry.ownerProvince,
        userPhone: seed.phone,
        userNationalCode: seed.nationalCode,
        activityTitle: card.title,
        stage: 'roles',
        title: roleName,
        subtitle:
          [card.detectedSpecialty, card.detectedTendency].filter(Boolean).join(' · ') ||
          card.roleHint,
        status: defaultStatus,
        latestNote: defaultNote,
        notesHistory: createInitialAuditNote(
          `${userId}-role-${roleIdx}`,
          defaultStatus,
          defaultNote,
          card.updatedAt,
          'کارشناس ارزیابی نقش‌ها'
        ),
        submittedAt: card.createdAt,
        updatedAt: card.updatedAt,
        evidence: {
          roleHierarchy: [roleName, card.detectedSpecialty, card.detectedTendency]
            .filter(Boolean)
            .join(' ← '),
          aiConfidencePercent:
            defaultStatus === 'verified'
              ? 94
              : defaultStatus === 'pending'
              ? 78
              : defaultStatus === 'unverified'
              ? 56
              : 34,
          aiReasoning: card.aiReasoning || card.summary,
          activityTitle: card.title,
          url: card.environments[0]?.url,
        },
      };
      items.push(applyOverride(roleItem, overrides));
    });

    // Skill rows
    (card.detectedSkills || []).slice(0, 3).forEach((skillName, skillIdx) => {
      let defaultStatus: AdminVerificationStatus = 'pending';
      let defaultNote = 'در انتظار بررسی نمونه‌کار مرتبط با این مهارت.';

      if (index === 0 && skillIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'رشته‌پست‌ها و یادداشت‌های رسانه‌ای با کیفیت نگارشی بالا تأیید شد.';
      } else if (index === 0 && skillIdx === 2) {
        defaultStatus = 'unverified';
        defaultNote = 'لطفاً ۲ نمونه ویدئوی کوتاه تدوین‌شده مستقیم بارگذاری شود.';
      } else if (index === 1 && skillIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'پورتفولیوی طراحی پوستر و تایپوگرافی تأیید شد.';
      } else if (index === 2 && skillIdx === 1) {
        defaultStatus = 'rejected';
        defaultNote = 'فایل ارائه‌شده توسط تیم دیگری تولید شده بود و احراز مهارت رد شد.';
      } else if (index === 3 && skillIdx === 0) {
        defaultStatus = 'verified';
        defaultNote = 'مخزن کد و دموی سامانه وب بررسی و احراز شد.';
      } else if (skillIdx === 1) {
        defaultStatus = 'pending';
        defaultNote = 'در صف بررسی کارشناس فنی مهارت.';
      } else if (skillIdx === 2) {
        defaultStatus = 'unverified';
        defaultNote = 'نیازمند ارائه مدرک یا نمونه‌کار تکمیلی برای احراز قطعی.';
      }

      const skillItem: AdminVerificationItem = {
        id: `${userId}-skill-${skillIdx}`,
        userId,
        userFullName: entry.ownerFullName,
        userUsername: entry.ownerUsername,
        userInitials: entry.ownerInitials,
        userProvince: entry.ownerProvince,
        userPhone: seed.phone,
        userNationalCode: seed.nationalCode,
        activityTitle: card.title,
        stage: 'skills',
        title: skillName,
        subtitle: `فعالیت: ${card.title}`,
        status: defaultStatus,
        latestNote: defaultNote,
        notesHistory: createInitialAuditNote(
          `${userId}-skill-${skillIdx}`,
          defaultStatus,
          defaultNote,
          card.updatedAt,
          'کارشناس ارزیابی مهارت'
        ),
        submittedAt: card.createdAt,
        updatedAt: card.updatedAt,
        evidence: {
          aiConfidencePercent:
            defaultStatus === 'verified'
              ? 92
              : defaultStatus === 'pending'
              ? 75
              : defaultStatus === 'unverified'
              ? 52
              : 28,
          aiReasoning: card.summary,
          documentName:
            skillIdx === 0
              ? `نمونه‌کار-${skillName}.pdf`
              : skillIdx === 1
              ? `گزارش-اجرا-${entry.ownerUsername}.zip`
              : undefined,
          documentUrl: card.environments[0]?.url,
          activityTitle: card.title,
        },
      };
      items.push(applyOverride(skillItem, overrides));
    });

    dossiers.push({
      userId,
      fullName: entry.ownerFullName,
      username: entry.ownerUsername,
      initials: entry.ownerInitials,
      province: entry.ownerProvince,
      phone: seed.phone,
      nationalCode: seed.nationalCode,
      education: seed.education,
      groupName: entry.ownerGroup,
      activitiesCount: 1,
      submittedAt: seed.submittedAt,
      items,
    });
  });

  return dossiers;
}

export function exportAdminItemsToCsv(items: AdminVerificationItem[]): void {
  const headers = [
    'شناسه ردیف',
    'نام کاربر',
    'کد ملی',
    'شماره همراه',
    'استان',
    'مرحله احراز',
    'عنوان مورد بررسی',
    'جزئیات',
    'وضعیت احراز',
    'آخرین یادداشت کارشناس',
    'آخرین به‌روزرسانی',
  ];

  const escapeCsv = (val: string) => {
    const clean = String(val ?? '').replace(/\r?\n/g, ' ');
    return `"${clean.replace(/"/g, '""')}"`;
  };

  const rows = items.map((item) =>
    [
      item.id,
      item.userFullName,
      item.userNationalCode,
      item.userPhone,
      item.userProvince,
      getAdminStageLabel(item.stage),
      item.title,
      item.subtitle,
      getAdminStatusLabel(item.status),
      item.latestNote || '',
      item.updatedAt,
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csvContent = `\uFEFF${[headers.map(escapeCsv).join(','), ...rows].join('\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `eshragh-admin-verifications-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
