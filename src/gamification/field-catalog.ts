import {
  BadgeCategory,
  CollaborationStageStatus,
  GamificationDatabaseSnapshot,
  GamificationEngineType,
  MissionType,
  OrgMembershipVerificationStatus,
  RewardActionType,
  RuleOperator,
  ServicePathLifecycleState,
  SkillProficiencyLevel,
  SkillVerificationStatus,
  TrustTier,
  UserGamificationProfile,
} from './types';

// ============================================================================
// Persian Metadata Catalogs & Dynamic Fact Extractor for 6-Engine Rule System
// ============================================================================

export const ENGINE_META: Record<
  GamificationEngineType,
  { label: string; shortLabel: string; description: string; color: string }
> = {
  progression: {
    label: 'موتور مسیر پیشرفت (Progression)',
    shortLabel: 'مسیر پیشرفت',
    description: 'مدیریت فصل‌ها، مراحل، مسیرهای موازی و شاخه‌ای و عبور سریع باتجربه‌ها',
    color: '#080A4F',
  },
  mission: {
    label: 'موتور مأموریت‌ها (Mission)',
    shortLabel: 'مأموریت‌ها',
    description: 'مدیریت مأموریت‌های فردی، گروهی، سازمانی و وزن پیشرفت مسیرها',
    color: '#3A81F6',
  },
  badge: {
    label: 'موتور نشان‌ها (Badge)',
    shortLabel: 'نشان‌ها',
    description: 'نشان‌های تخصصی (نقش/مهارت)، مشارکتی و مسیر پیشرفت با تفکیک احراز از خوداظهاری',
    color: '#8C5E2C',
  },
  points: {
    label: 'موتور امتیاز و سطح (Points & Levels)',
    shortLabel: 'امتیاز و سطح',
    description: 'امتیازهای رفتاری و مشارکتی مستقل (بدون امتیاز برای فرم‌های شناسنامه‌ای/علمی)',
    color: '#37BEC1',
  },
  collaboration: {
    label: 'موتور تعامل و هم‌افزایی (Collaboration)',
    shortLabel: 'تعامل و هم‌افزایی',
    description: 'کشف اعضا، بازخورد معتبر و چرخه ۵مرحله‌ای همکاری تا تأیید نتیجه',
    color: '#0C5C3D',
  },
  service_path: {
    label: 'موتور مسیرهای اختصاصی خدمات (Service Path)',
    shortLabel: 'مسیرهای خدمات',
    description: 'مسیرهای شهریه، بیمه و حمایت با تفکیک کامل وضعیت گیمیفیکیشن از تأیید رسمی',
    color: '#6D28D9',
  },
  // Legacy domain aliases kept compatible
  identity: {
    label: 'حوزه هویت و احراز',
    shortLabel: 'هویت',
    description: 'وضعیت احراز هویت شخصی، علمی (خوداظهاری) و شناسنامه عضو',
    color: '#080A4F',
  },
  skill: {
    label: 'حوزه مهارت و توانمندی',
    shortLabel: 'مهارت',
    description: 'درختواره ۸ نقش و ۳۰۰+ مهارت با تفکیک سطح خوداظهاری و احرازشده',
    color: '#37BEC1',
  },
  presence: {
    label: 'حوزه حضور و رسانه',
    shortLabel: 'حضور و تشکل',
    description: 'مالکیت محیط‌های فعالیت دیجیتال و عضویت‌های تشکلی',
    color: '#3A81F6',
  },
  social: {
    label: 'حوزه کشف و ارتباطات',
    shortLabel: 'شبکه‌سازی',
    description: 'کشف اعضا، بازخورد معتبر و ارتباطات تخصصی',
    color: '#8C5E2C',
  },
};

export const PRIMARY_SIX_ENGINES: GamificationEngineType[] = [
  'progression',
  'mission',
  'badge',
  'points',
  'collaboration',
  'service_path',
];

export const SKILL_LEVEL_LABELS: Record<SkillProficiencyLevel, string> = {
  1: 'ضعیف',
  2: 'متوسط',
  3: 'خوب',
  4: 'خیلی خوب',
};

export const VERIFIED_SKILL_LEVEL_LABELS: Record<0 | SkillProficiencyLevel, string> = {
  0: 'احراز نشده',
  1: 'ضعیف (احرازشده)',
  2: 'متوسط (احرازشده)',
  3: 'خوب (احرازشده)',
  4: 'خیلی خوب (احرازشده)',
};

export const SKILL_STATUS_LABELS: Record<
  SkillVerificationStatus,
  { label: string; badgeCls: string }
> = {
  self_declared: { label: 'خوداظهاری', badgeCls: 'bg-ui-gray-soft text-status-gray' },
  documented: { label: 'مستند ارائه‌شده', badgeCls: 'bg-ui-blue-soft text-status-blue' },
  pending_evaluation: { label: 'در انتظار ارزیابی', badgeCls: 'bg-ui-yellow-soft text-[#A16207]' },
  evaluated: { label: 'ارزیابی‌شده', badgeCls: 'bg-ui-tertiary-soft text-brand-primary' },
  verified: { label: 'احرازشده رسمی', badgeCls: 'bg-ui-green-soft text-status-green' },
  rejected: { label: 'ردشده', badgeCls: 'bg-ui-red-soft text-status-red' },
  expired: { label: 'منقضی‌شده', badgeCls: 'bg-ui-gray-soft text-status-gray' },
};

export const ORG_MEMBERSHIP_STATUS_LABELS: Record<
  OrgMembershipVerificationStatus,
  { label: string; isVerified: boolean }
> = {
  self_declared: { label: 'خوداظهاری (معرفی‌شده توسط عضو)', isVerified: false },
  confirmed_by_org_manager: { label: 'تأییدشده توسط مدیر تشکل', isVerified: true },
  verified_org_role: { label: 'مسئولیت تأییدشده در تشکل', isVerified: true },
};

export const SERVICE_PATH_LIFECYCLE_LABELS: Record<
  ServicePathLifecycleState,
  { label: string; stepIndex: number; badgeCls: string; isOfficialDecision: boolean }
> = {
  gamification_not_started: {
    label: '۱. مسیر گیمیفیکیشن شروع نشده است',
    stepIndex: 1,
    badgeCls: 'bg-ui-gray-soft text-status-gray',
    isOfficialDecision: false,
  },
  gamification_in_progress: {
    label: '۲. مسیر گیمیفیکیشن در حال انجام است',
    stepIndex: 2,
    badgeCls: 'bg-ui-blue-soft text-status-blue',
    isOfficialDecision: false,
  },
  gamification_completed: {
    label: '۳. شرایط گیمیفیکیشن تکمیل شده است (نیازمند ثبت و بررسی رسمی)',
    stepIndex: 3,
    badgeCls: 'bg-ui-tertiary-soft text-brand-primary',
    isOfficialDecision: false,
  },
  service_requested: {
    label: '۴. درخواست خدمت ثبت شده است',
    stepIndex: 4,
    badgeCls: 'bg-ui-yellow-soft text-[#A16207]',
    isOfficialDecision: false,
  },
  official_review_in_progress: {
    label: '۵. شرایط رسمی خدمت در حال بررسی است',
    stepIndex: 5,
    badgeCls: 'bg-ui-yellow-soft text-[#A16207]',
    isOfficialDecision: false,
  },
  approved: {
    label: '۶. درخواست توسط مرجع رسمی تأیید شده است',
    stepIndex: 6,
    badgeCls: 'bg-ui-green-soft text-status-green',
    isOfficialDecision: true,
  },
  rejected: {
    label: '۷. درخواست توسط مرجع رسمی رد شده است',
    stepIndex: 7,
    badgeCls: 'bg-ui-red-soft text-status-red',
    isOfficialDecision: true,
  },
  service_activated: {
    label: '۸. خدمت به‌صورت رسمی فعال شده است',
    stepIndex: 8,
    badgeCls: 'bg-status-green text-brand-surface',
    isOfficialDecision: true,
  },
};

export const COLLAB_STAGE_LABELS: Record<CollaborationStageStatus, string> = {
  draft: 'پیش‌نویس',
  requested: 'درخواست ارسال‌شده (بدون اعتبار همکاری موفق)',
  accepted: 'پذیرفته‌شده',
  in_progress: 'در حال اجرا',
  awaiting_confirmation: 'نتیجه ثبت‌شده (در انتظار تأیید طرف مقابل)',
  mutually_verified: 'همکاری موفق و تأییدشده دوطرفه',
  disputed: 'مورد اختلاف / نیازمند بررسی ناظر',
};

export const TRUST_TIER_META: Record<
  TrustTier,
  { label: string; level: number; badgeColor: string; description: string }
> = {
  self_declared: {
    label: 'خوداظهاری‌شده',
    level: 1,
    badgeColor: '#737373',
    description: 'اطلاعات ثبت‌شده توسط عضو بدون تأیید پلتفرم یا مرجع',
  },
  documented: {
    label: 'مستندشده',
    level: 2,
    badgeColor: '#3A81F6',
    description: 'همراه با مدرک، نمونه‌کار یا درخواست ثبت‌شده',
  },
  verified: {
    label: 'تأییدشده',
    level: 3,
    badgeColor: '#0C5C3D',
    description: 'تأییدشده توسط ارزیاب، مدیر تشکل یا سامانه رسمی',
  },
  real_verified_outcome: {
    label: 'فعالیت واقعی و نتیجه تأییدشده',
    level: 4,
    badgeColor: '#8C5E2C',
    description: 'بازخورد معتبر یا همکاری واقعی با تأیید متقابل طرفین',
  },
};

export const BADGE_CATEGORY_LABELS: Record<BadgeCategory, string> = {
  role: 'نشان نقش تخصصی',
  skill: 'نشان مهارت تخصصی',
  identity: 'نشان‌های هویتی',
  education: 'نشان‌های علمی',
  activity: 'نشان‌های فعالیت',
  media: 'نشان‌های رسانه‌ای',
  networking: 'نشان‌های تعامل و ارتباط',
  feedback: 'نشان‌های بازخورد',
  collaboration: 'نشان‌های همکاری',
  service: 'نشان‌های خدمت‌رسانی',
  organization: 'نشان‌های تشکلی',
  progression: 'نشان‌های مسیر پیشرفت و فصل',
  special: 'نشان‌های ویژه و فراخوان',
};

export const MISSION_TYPE_LABELS: Record<MissionType, string> = {
  profile_intro: 'معرفی و تکمیل اطلاعات',
  verification: 'احراز و اعتبارسنجی',
  skill_intro: 'معرفی مهارت',
  skill_evaluation: 'ارزیابی مهارت',
  member_discovery: 'کشف افراد',
  feedback_give: 'بازخورد دادن',
  feedback_receive: 'دریافت بازخورد',
  synergy_send: 'ارسال درخواست هم‌افزایی',
  synergy_accept: 'پذیرش درخواست هم‌افزایی',
  collaboration: 'انجام همکاری واقعی',
  group_participation: 'مشارکت گروهی',
  call_participation: 'شرکت در فراخوان',
  service_delivery: 'انجام خدمت به اعضا',
  service_path: 'مأموریت اختصاصی خدمات و حمایت‌ها',
  single_step: 'یک‌مرحله‌ای',
  multi_step: 'چندمرحله‌ای',
  chained: 'زنجیره‌ای',
  daily: 'روزانه',
  weekly: 'هفتگی',
  monthly: 'ماهانه',
  seasonal: 'مناسبتی',
  individual: 'فردی',
  group: 'گروهی',
  organization: 'سازمانی / تشکلی',
  collaborative: 'مشارکتی',
  secret: 'مخفی',
  event_driven: 'مبتنی بر رویداد',
};

export const REWARD_ACTION_LABELS: Record<RewardActionType, string> = {
  award_points: 'اعطای امتیاز',
  grant_badge: 'اعطای نشان',
  promote_level: 'ارتقای سطح',
  unlock_mission: 'باز شدن مأموریت جدید',
  grant_capability: 'دسترسی به قابلیت جدید',
  grant_title: 'اعطای عنوان ویژه',
  contribution_credit: 'اعتبار مشارکت',
  collective_reward: 'پاداش جمعی / تشکلی',
  event_invitation: 'دعوت به رویداد یا برنامه ویژه',
};

export interface OperatorMeta {
  operator: RuleOperator;
  label: string;
  needsValue: boolean;
  needsSecondValue?: boolean;
  applicableTypes: Array<'string' | 'number' | 'boolean' | 'array' | 'date'>;
}

export const RULE_OPERATORS: OperatorMeta[] = [
  { operator: 'eq', label: 'مساوی (=)', needsValue: true, applicableTypes: ['string', 'number', 'boolean'] },
  { operator: 'neq', label: 'نامساوی (≠)', needsValue: true, applicableTypes: ['string', 'number', 'boolean'] },
  { operator: 'gt', label: 'بزرگ‌تر (>)', needsValue: true, applicableTypes: ['number'] },
  { operator: 'lt', label: 'کوچک‌تر (<)', needsValue: true, applicableTypes: ['number'] },
  { operator: 'gte', label: 'بزرگ‌تر یا مساوی (≥)', needsValue: true, applicableTypes: ['number'] },
  { operator: 'lte', label: 'کوچک‌تر یا مساوی (≤)', needsValue: true, applicableTypes: ['number'] },
  { operator: 'contains', label: 'شامل', needsValue: true, applicableTypes: ['string', 'array'] },
  { operator: 'not_contains', label: 'عدم شمول', needsValue: true, applicableTypes: ['string', 'array'] },
  { operator: 'exists', label: 'وجود دارد', needsValue: false, applicableTypes: ['string', 'number', 'boolean', 'array', 'date'] },
  { operator: 'not_exists', label: 'وجود ندارد', needsValue: false, applicableTypes: ['string', 'number', 'boolean', 'array', 'date'] },
  { operator: 'count_min', label: 'تعداد حداقل', needsValue: true, applicableTypes: ['number', 'array'] },
  { operator: 'count_max', label: 'تعداد حداکثر', needsValue: true, applicableTypes: ['number', 'array'] },
  { operator: 'in_time_range', label: 'در بازه زمانی', needsValue: true, needsSecondValue: true, applicableTypes: ['date', 'string'] },
  { operator: 'is_completed', label: 'تکمیل شده', needsValue: false, applicableTypes: ['boolean', 'string', 'array'] },
  { operator: 'is_verified', label: 'تأیید شده', needsValue: false, applicableTypes: ['boolean', 'string'] },
];

export interface RuleFieldMeta {
  field: string;
  label: string;
  group: 'identity' | 'skill' | 'presence' | 'social' | 'collaboration' | 'gamification';
  valueType: 'string' | 'number' | 'boolean' | 'array' | 'date';
  options?: Array<{ value: string; label: string }>;
  placeholder?: string;
}

export const RULE_FIELD_CATALOG: RuleFieldMeta[] = [
  // Identity & Scientific (Info vs Verification)
  {
    field: 'identity.personalStatus',
    label: 'وضعیت احراز هویت شخصی',
    group: 'identity',
    valueType: 'string',
    options: [
      { value: 'not_submitted', label: 'ثبت‌نشده' },
      { value: 'submitted', label: 'ثبت‌شده' },
      { value: 'documented', label: 'مستندشده' },
      { value: 'verified', label: 'تأییدشده' },
      { value: 'rejected', label: 'ردشده' },
    ],
  },
  { field: 'identity.shahkarVerified', label: 'احراز شاهکار', group: 'identity', valueType: 'boolean' },
  { field: 'identity.basicProfileCompleted', label: 'تکمیل پروفایل پایه', group: 'identity', valueType: 'boolean' },
  {
    field: 'education.status',
    label: 'وضعیت اطلاعات علمی (خوداظهاری/احرازشده)',
    group: 'identity',
    valueType: 'string',
    options: [
      { value: 'not_submitted', label: 'ثبت‌نشده' },
      { value: 'submitted', label: 'خوداظهاری' },
      { value: 'documented', label: 'مستندشده' },
      { value: 'verified', label: 'تأییدشده رسمی' },
    ],
  },
  {
    field: 'education.track',
    label: 'مسیر علمی (حوزوی/دانشگاهی)',
    group: 'identity',
    valueType: 'string',
    options: [
      { value: 'seminary', label: 'حوزوی' },
      { value: 'university', label: 'دانشگاهی' },
      { value: 'both', label: 'حوزوی و دانشگاهی' },
      { value: 'none', label: 'نامشخص' },
    ],
  },
  { field: 'education.level', label: 'مقطع / سطح علمی', group: 'identity', valueType: 'string' },
  { field: 'education.hasLevelSpecified', label: 'ثبت اطلاعات علمی (خوداظهاری)', group: 'identity', valueType: 'boolean' },
  { field: 'user.cohortTags', label: 'برچسب جامعه هدف رسمی (بیمه/شهریه/...)', group: 'identity', valueType: 'array', placeholder: 'howzeh_stipend_eligible' },

  // Skills (Self-Declared vs Evaluated vs Verified)
  { field: 'skills.totalCount', label: 'تعداد کل مهارت‌های معرفی‌شده', group: 'skill', valueType: 'number' },
  { field: 'skills.documentedCount', label: 'تعداد مهارت‌های دارای مستند / نمونه‌کار', group: 'skill', valueType: 'number' },
  { field: 'skills.evaluatedCount', label: 'تعداد مهارت‌های ارزیابی‌شده', group: 'skill', valueType: 'number' },
  { field: 'skills.verifiedCount', label: 'تعداد مهارت‌های احرازشده رسمی', group: 'skill', valueType: 'number' },
  { field: 'skills.verifiedHighLevelCount', label: 'تعداد مهارت‌های احرازشده سطح خوب یا خیلی خوب', group: 'skill', valueType: 'number' },
  { field: 'skills.roleIds', label: 'نقش‌های تخصصی معرفی‌شده', group: 'skill', valueType: 'array', placeholder: 'role-01 .. role-08' },
  { field: 'skills.rolesCount', label: 'تعداد نقش‌های تخصصی معرفی‌شده', group: 'skill', valueType: 'number' },
  { field: 'skills.skillTitles', label: 'عناوین مهارت‌های ثبت‌شده', group: 'skill', valueType: 'array' },
  { field: 'skills.verifiedSkillTitles', label: 'عناوین مهارت‌های احرازشده', group: 'skill', valueType: 'array' },
  { field: 'skills.maxVerifiedLevel', label: 'بالاترین سطح مهارت احرازشده (۱ تا ۴)', group: 'skill', valueType: 'number' },

  // Presence, Media Ownership & Organizations
  { field: 'presence.environmentsTotal', label: 'تعداد کل لینک‌های محیط فعالیت', group: 'presence', valueType: 'number' },
  { field: 'presence.environmentsVerified', label: 'تعداد لینک‌های دارای مالکیت احرازشده', group: 'presence', valueType: 'number' },
  { field: 'presence.verifiedPlatforms', label: 'بسترهای با مالکیت احرازشده', group: 'presence', valueType: 'array' },
  { field: 'presence.activityProfileCompleted', label: 'تکمیل شناسنامه فعالیت', group: 'presence', valueType: 'boolean' },
  { field: 'presence.hasIndividualOrVerifiedOrg', label: 'فعالیت فردی یا عضویت تأییدشده در تشکل', group: 'presence', valueType: 'boolean' },
  { field: 'presence.organizationsTotalCount', label: 'تعداد عضویت‌های تشکلی ثبت‌شده', group: 'presence', valueType: 'number' },
  { field: 'presence.verifiedOrganizationsCount', label: 'تعداد عضویت‌های تأییدشده توسط مدیر تشکل', group: 'presence', valueType: 'number' },
  { field: 'presence.isOrgManager', label: 'دارای مسئولیت تأییدشده در تشکل', group: 'presence', valueType: 'boolean' },

  // Discovery, Feedback & Social Connections
  { field: 'social.discoveredProfilesCount', label: 'تعداد پروفایل‌های تخصصی مشاهده‌شده (کشف اعضا)', group: 'social', valueType: 'number' },
  { field: 'feedback.validGivenCount', label: 'تعداد بازخوردهای معتبر ارسالی (تأییدشده)', group: 'social', valueType: 'number' },
  { field: 'feedback.validReceivedCount', label: 'تعداد بازخوردهای معتبر دریافتی', group: 'social', valueType: 'number' },
  { field: 'social.sentConnectionsCount', label: 'تعداد درخواست‌های ارتباط / هم‌افزایی ارسالی', group: 'social', valueType: 'number' },
  { field: 'social.acceptedConnectionsCount', label: 'تعداد ارتباطات معتبر پذیرفته‌شده', group: 'social', valueType: 'number' },
  { field: 'social.complementaryConnectionsCount', label: 'تعداد ارتباط با متخصصان مکمل', group: 'social', valueType: 'number' },
  { field: 'social.verifiedReferralsCount', label: 'تعداد معرفی اعضای جدید احرازشده', group: 'social', valueType: 'number' },

  // Collaborations, Collective Activities & Special Calls
  { field: 'collaboration.totalCount', label: 'تعداد کل درخواست‌های همکاری ثبت‌شده', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.requestedCount', label: 'تعداد درخواست‌های همکاری ارسال‌شده', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.acceptedCount', label: 'تعداد همکاری‌های پذیرفته‌شده / در جریان', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.outcomeSubmittedCount', label: 'تعداد همکاری‌های با نتیجه ثبت‌شده', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.mutuallyVerifiedCount', label: 'تعداد همکاری‌های موفق و تأییدشده دوطرفه', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.verifiedServicesOfferedCount', label: 'تعداد خدمات ارائه‌شده تأییدشده', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.verifiedServicesReceivedCount', label: 'تعداد خدمات دریافت‌شده تأییدشده', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.verifiedJointProjectsCount', label: 'تعداد پروژه‌های مشترک تأییدشده', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.collectiveActivitiesCount', label: 'تعداد مشارکت‌ها در فعالیت‌های جمعی', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.specialCallsCount', label: 'تعداد شرکت در فراخوان‌ها و پروژه‌های ویژه', group: 'collaboration', valueType: 'number' },
  { field: 'collaboration.avgQualityRating', label: 'میانگین امتیاز کیفیت همکاری (۱ تا ۵)', group: 'collaboration', valueType: 'number' },

  // Gamification Metrics
  { field: 'gamification.points.progress', label: 'امتیاز پیشرفت (XP)', group: 'gamification', valueType: 'number' },
  { field: 'gamification.points.participation', label: 'امتیاز مشارکت', group: 'gamification', valueType: 'number' },
  { field: 'gamification.points.social_trust', label: 'اعتبار اجتماعی', group: 'gamification', valueType: 'number' },
  { field: 'gamification.points.collective', label: 'امتیاز مشارکت جمعی', group: 'gamification', valueType: 'number' },
  { field: 'gamification.levelRank', label: 'رتبه سطح فعلی عضو', group: 'gamification', valueType: 'number' },
  { field: 'gamification.earnedBadgeCodes', label: 'نشان‌های دریافت‌شده (کد نشان)', group: 'gamification', valueType: 'array' },
  { field: 'gamification.completedMissionCodes', label: 'مأموریت‌های تکمیل‌شده (کد مأموریت)', group: 'gamification', valueType: 'array' },
  { field: 'gamification.completedChapterCodes', label: 'فصل‌های تکمیل‌شده (کد فصل)', group: 'gamification', valueType: 'array' },
  { field: 'gamification.isActiveUser', label: 'عضو فعال در سامانه', group: 'gamification', valueType: 'boolean' },
  { field: 'gamification.daysSinceRegistration', label: 'روزهای گذشته از ثبت‌نام', group: 'gamification', valueType: 'number' },
  { field: 'gamification.registeredAt', label: 'تاریخ ثبت‌نام', group: 'gamification', valueType: 'date' },
  { field: 'event.type', label: 'نوع رویداد جاری', group: 'gamification', valueType: 'string' },
  { field: 'event.trustTier', label: 'سطح اعتبار رویداد جاری', group: 'gamification', valueType: 'string' },
];

export function getFieldLabel(field: string): string {
  return RULE_FIELD_CATALOG.find((f) => f.field === field)?.label || field;
}

export function getOperatorLabel(op: RuleOperator): string {
  return RULE_OPERATORS.find((o) => o.operator === op)?.label || op;
}

/** Compute user's active point balances from the immutable ledger (by pointType.id and pointType.code) */
export function computeUserPointBalances(
  userId: string,
  state: GamificationDatabaseSnapshot
): { byId: Record<string, number>; byCode: Record<string, number> } {
  const byId: Record<string, number> = {};
  const byCode: Record<string, number> = {};
  const codeById = new Map<string, string>();

  for (const pt of state.pointTypes) {
    byId[pt.id] = 0;
    byCode[pt.code] = 0;
    codeById.set(pt.id, pt.code);
  }

  for (const entry of state.pointLedger) {
    if (entry.userId !== userId) continue;
    // Suspended entries are paused without reversal; revoked entries are offset by their compensating reversal entry
    if (entry.status === 'suspended') continue;
    byId[entry.pointTypeId] = (byId[entry.pointTypeId] || 0) + entry.amount;
    const code = codeById.get(entry.pointTypeId);
    if (code) {
      byCode[code] = (byCode[code] || 0) + entry.amount;
    }
  }

  for (const k of Object.keys(byId)) {
    if (byId[k] < 0) byId[k] = 0;
  }
  for (const k of Object.keys(byCode)) {
    if (byCode[k] < 0) byCode[k] = 0;
  }

  return { byId, byCode };
}

/** Extract deterministic facts across all 5 identity dimensions & 6 gamification engines */
export function extractUserFacts(
  profile: UserGamificationProfile,
  state: GamificationDatabaseSnapshot,
  eventContext?: { type: string; trustTier: TrustTier; payload?: Record<string, unknown> }
): Record<string, unknown> {
  const balances = computeUserPointBalances(profile.userId, state);

  const verifiedSkills = profile.skills.filter(
    (s) => s.verificationStatus === 'verified' && s.verifiedLevel > 0
  );
  const evaluatedSkills = profile.skills.filter(
    (s) => s.verificationStatus === 'evaluated' || s.verificationStatus === 'verified'
  );
  const documentedSkills = profile.skills.filter(
    (s) =>
      s.verificationStatus === 'documented' ||
      s.verificationStatus === 'pending_evaluation' ||
      s.verificationStatus === 'evaluated' ||
      s.verificationStatus === 'verified' ||
      s.evidenceItems.length > 0
  );
  const verifiedHighSkills = verifiedSkills.filter((s) => s.verifiedLevel >= 3);
  const maxVerifiedLevel = verifiedSkills.reduce((m, s) => Math.max(m, s.verifiedLevel), 0);

  const envLinks = profile.environmentLinks || [];
  const envsTotal = Math.max(profile.environmentsTotal, envLinks.length);
  const envsVerified = Math.max(
    profile.environmentsVerified,
    envLinks.filter((l) => l.ownershipStatus === 'verified').length
  );

  const verifiedOrgs = profile.organizations.filter(
    (o) =>
      o.membershipStatus === 'confirmed_by_org_manager' ||
      o.membershipStatus === 'verified_org_role' ||
      o.verificationStatus === 'verified'
  );
  const isOrgManager = profile.organizations.some(
    (o) =>
      o.membershipStatus === 'verified_org_role' ||
      ((o.role === 'manager' || o.role === 'founder') && o.verificationStatus === 'verified')
  );

  const acceptedConnections = profile.connections.filter((c) => c.status === 'accepted');
  const complementaryConnections = acceptedConnections.filter((c) => c.isComplementarySkill);
  const verifiedReferrals = profile.referrals.filter((r) => r.referredIdentityVerified);

  const validFeedbacksGiven = (profile.feedbacksGiven || []).filter(
    (f) => f.isValidQuality && !f.reportedInappropriate && f.recipientConfirmed
  );
  const validFeedbacksReceived = (profile.feedbacksReceived || []).filter(
    (f) => f.isValidQuality && !f.reportedInappropriate
  );

  const requestedCollabs = profile.collaborations.filter((c) => c.status !== 'draft');
  const acceptedCollabs = profile.collaborations.filter(
    (c) =>
      c.status === 'accepted' ||
      c.status === 'in_progress' ||
      c.status === 'awaiting_confirmation' ||
      c.status === 'mutually_verified'
  );
  const outcomeSubmittedCollabs = profile.collaborations.filter(
    (c) =>
      (c.status === 'awaiting_confirmation' || c.status === 'mutually_verified') &&
      Boolean(c.outcomeSummary?.trim())
  );
  const mutuallyVerifiedCollabs = profile.collaborations.filter(
    (c) =>
      c.status === 'mutually_verified' &&
      c.initiatorConfirmed &&
      c.counterpartyConfirmed &&
      Boolean(c.outcomeSummary?.trim())
  );
  const verifiedOffered = mutuallyVerifiedCollabs.filter((c) => c.type === 'service_offered');
  const verifiedReceived = mutuallyVerifiedCollabs.filter((c) => c.type === 'service_received');
  const verifiedJointProjects = mutuallyVerifiedCollabs.filter(
    (c) => c.type === 'joint_project' || c.type === 'team_collaboration'
  );
  const ratedCollabs = mutuallyVerifiedCollabs.filter(
    (c) => typeof c.qualityRating === 'number' && c.qualityRating > 0
  );
  const avgQualityRating =
    ratedCollabs.length > 0
      ? Number(
          (
            ratedCollabs.reduce((sum, c) => sum + (c.qualityRating || 0), 0) / ratedCollabs.length
          ).toFixed(2)
        )
      : 0;

  const badgeById = new Map(state.badges.map((b) => [b.id, b]));
  const earnedBadgeCodes = state.userBadges
    .filter((ub) => ub.userId === profile.userId && ub.status === 'active')
    .map((ub) => badgeById.get(ub.badgeId)?.code || ub.badgeId);

  const missionById = new Map(state.missions.map((m) => [m.id, m]));
  const completedMissionCodes = state.userMissions
    .filter((um) => um.userId === profile.userId && um.status === 'completed')
    .map((um) => missionById.get(um.missionId)?.code || um.missionId);

  const chapterCodeById = new Map<string, string>();
  for (const p of state.progressionPaths || []) {
    for (const ch of p.chapters) chapterCodeById.set(ch.id, ch.code);
  }
  const completedChapterCodes = (state.userPathProgress || [])
    .filter((up) => up.userId === profile.userId)
    .flatMap((up) => up.completedChapterIds.map((cid) => chapterCodeById.get(cid) || cid));

  const currentLevel = state.levels.find((l) => l.id === profile.currentLevelId);
  const regMs = new Date(profile.registeredAt).getTime();
  const daysSinceRegistration = Number.isFinite(regMs)
    ? Math.max(0, Math.floor((Date.now() - regMs) / (1000 * 60 * 60 * 24)))
    : 0;

  const roleIds = Array.from(new Set([...profile.primaryRoleIds, ...profile.skills.map((s) => s.roleId)]));

  const facts: Record<string, unknown> = {
    'identity.personalStatus': profile.personalIdentityStatus,
    'identity.shahkarVerified': profile.shahkarVerified,
    'identity.personalDocumentsCount': profile.personalIdentityDocumentsCount,
    'identity.basicProfileCompleted': Boolean(profile.fullName?.trim() && profile.province?.trim()),

    'education.status': profile.educationStatus,
    'education.track': profile.educationTrack,
    'education.level': profile.educationLevel,
    'education.hasLevelSpecified': Boolean(profile.educationLevel && profile.educationLevel.trim().length > 0),
    'education.documentsCount': profile.educationDocumentsCount,
    'user.cohortTags': profile.cohortTags || [],

    'skills.totalCount': profile.skills.length,
    'skills.documentedCount': documentedSkills.length,
    'skills.evaluatedCount': evaluatedSkills.length,
    'skills.verifiedCount': verifiedSkills.length,
    'skills.verifiedHighLevelCount': verifiedHighSkills.length,
    'skills.roleIds': roleIds,
    'skills.rolesCount': roleIds.length,
    'skills.skillTitles': profile.skills.map((s) => s.skillTitle),
    'skills.verifiedSkillTitles': verifiedSkills.map((s) => s.skillTitle),
    'skills.maxVerifiedLevel': maxVerifiedLevel,

    'presence.environmentsTotal': envsTotal,
    'presence.environmentsVerified': envsVerified,
    'presence.verifiedPlatforms': profile.verifiedPlatformTypes,
    'presence.activityIdentityMode': profile.activityIdentityMode,
    'presence.activityProfileCompleted': profile.activityProfileCompleted,
    'presence.hasIndividualOrVerifiedOrg':
      (profile.activityIdentityMode === 'individual' && profile.activityProfileCompleted) ||
      verifiedOrgs.length > 0,
    'presence.organizationsTotalCount': profile.organizations.length,
    'presence.verifiedOrganizationsCount': verifiedOrgs.length,
    'presence.isOrgManager': isOrgManager,

    'social.discoveredProfilesCount': profile.discoveredProfilesCount || 0,
    'feedback.validGivenCount': validFeedbacksGiven.length,
    'feedback.validReceivedCount': validFeedbacksReceived.length,
    'social.sentConnectionsCount': profile.connections.length,
    'social.acceptedConnectionsCount': acceptedConnections.length,
    'social.complementaryConnectionsCount': complementaryConnections.length,
    'social.verifiedReferralsCount': verifiedReferrals.length,
    'social.introductionsCount': profile.introductionsCount,

    'collaboration.totalCount': profile.collaborations.length,
    'collaboration.requestedCount': requestedCollabs.length,
    'collaboration.acceptedCount': acceptedCollabs.length,
    'collaboration.outcomeSubmittedCount': outcomeSubmittedCollabs.length,
    'collaboration.mutuallyVerifiedCount': mutuallyVerifiedCollabs.length,
    'collaboration.verifiedServicesOfferedCount': verifiedOffered.length,
    'collaboration.verifiedServicesReceivedCount': verifiedReceived.length,
    'collaboration.verifiedJointProjectsCount': verifiedJointProjects.length,
    'collaboration.collectiveActivitiesCount': profile.collectiveActivitiesCount || 0,
    'collaboration.specialCallsCount': profile.specialCallsParticipatedCount || 0,
    'collaboration.avgQualityRating': avgQualityRating,

    'gamification.points.progress': balances.byCode.progress || 0,
    'gamification.points.participation': balances.byCode.participation || 0,
    'gamification.points.social_trust': balances.byCode.social_trust || 0,
    'gamification.points.trust': balances.byCode.social_trust || balances.byCode.trust || 0,
    'gamification.points.impact': balances.byCode.participation || balances.byCode.impact || 0,
    'gamification.points.collective': balances.byCode.collective || 0,
    'gamification.levelRank': currentLevel?.rank || 0,
    'gamification.earnedBadgeCodes': earnedBadgeCodes,
    'gamification.completedMissionCodes': completedMissionCodes,
    'gamification.completedChapterCodes': completedChapterCodes,
    'gamification.isActiveUser': profile.isActive,
    'gamification.daysSinceRegistration': daysSinceRegistration,
    'gamification.registeredAt': profile.registeredAt,

    'event.type': eventContext?.type || '',
    'event.trustTier': eventContext?.trustTier || 'self_declared',
  };

  for (const [code, val] of Object.entries(balances.byCode)) {
    facts[`gamification.points.${code}`] = val;
  }

  if (eventContext?.payload) {
    for (const [k, v] of Object.entries(eventContext.payload)) {
      facts[`event.payload.${k}`] = v;
    }
  }

  return facts;
}
