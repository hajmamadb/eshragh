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

  // Aggregate all user-level environments, attachments & samples for full context
  const allUserEnvironments = cards
    .flatMap((c) => c.environments || [])
    .filter((env, idx, arr) => arr.findIndex((other) => other.id === env.id) === idx);
  const allUserAttachments = cards
    .flatMap((c) => c.mediaAttachments || [])
    .filter((att, idx, arr) => arr.findIndex((other) => other.id === att.id) === idx);
  const allUserSamples = userActivity.samples || [];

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
      relatedCard: cards[0],
      relatedEnvironments: allUserEnvironments,
      relatedAttachments: allUserAttachments,
      relatedSamples: allUserSamples,
      userActivityDescription: userActivity.description || cards[0]?.summary,
    },
  };
  items.push(applyOverride(identityItem, overrides));

  // Ownership, Roles, Skills from registered cards
  const seenRoles = new Set<string>();
  const seenSkills = new Set<string>();

  for (const card of cards) {
    const cardAttachments = (card.mediaAttachments || []).filter(
      (att, idx, arr) => arr.findIndex((other) => other.id === att.id) === idx
    );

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
          relatedCard: card,
          relatedEnvironments: card.environments || [],
          relatedAttachments: cardAttachments,
          relatedSamples: allUserSamples,
          userActivityDescription: userActivity.description || card.summary,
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
          aiReasoning: verdict?.reasoning || card.aiReasoning || card.summary,
          documentName:
            verdict?.submittedDocumentName || cardAttachments[0]?.name,
          documentId: verdict?.submittedDocumentId,
          documentUrl:
            verdict?.submittedDocumentUrl || card.environments?.[0]?.url,
          url: card.environments?.[0]?.url,
          handleOrDomain: card.environments?.[0]?.handleOrDomain,
          activityTitle: card.title,
          relatedCard: card,
          relatedEnvironments: card.environments || [],
          relatedAttachments: cardAttachments,
          relatedSamples: allUserSamples,
          userActivityDescription: userActivity.description || card.summary,
          verdictStatus: verdict?.status,
          requiredDocumentHint: verdict?.requiredDocumentHint,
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
          aiReasoning: verdict?.reasoning || card.aiReasoning || card.summary,
          documentName:
            verdict?.submittedDocumentName || cardAttachments[0]?.name,
          documentId: verdict?.submittedDocumentId,
          documentUrl:
            verdict?.submittedDocumentUrl || card.environments?.[0]?.url,
          url: card.environments?.[0]?.url,
          handleOrDomain: card.environments?.[0]?.handleOrDomain,
          activityTitle: card.title,
          relatedCard: card,
          relatedEnvironments: card.environments || [],
          relatedAttachments: cardAttachments,
          relatedSamples: allUserSamples,
          userActivityDescription: userActivity.description || card.summary,
          verdictStatus: verdict?.status,
          requiredDocumentHint: verdict?.requiredDocumentHint,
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
