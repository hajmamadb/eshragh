import {
  ActivityCategoryId,
  ActivityEnvironment,
  ExperienceDuration,
  ParticipationType,
  TargetAudience,
} from '../types/activity';
import { SkillLevel } from '../types/diagnosis';
import { UserLifecycleStatus } from '../types/user';

export const IRAN_PROVINCES = [
  'تهران',
  'قم',
  'خراسان رضوی',
  'اصفهان',
  'فارس',
  'آذربایجان شرقی',
  'آذربایجان غربی',
  'البرز',
  'اردبیل',
  'بوشهر',
  'چهارمحال و بختیاری',
  'خراسان جنوبی',
  'خراسان شمالی',
  'خوزستان',
  'زنجان',
  'سمنان',
  'سیستان و بلوچستان',
  'قزوین',
  'کردستان',
  'کرمان',
  'کرمانشاه',
  'کهگیلویه و بویراحمد',
  'گلستان',
  'گیلان',
  'لرستان',
  'مازندران',
  'مرکزی',
  'هرمزگان',
  'همدان',
  'یزد',
  'ایلام',
];

export const SEMINARY_LEVELS = [
  'پایه ۱ تا ۳ (مقدمات)',
  'پایه ۴ تا ۶ (سطح یک)',
  'پایه ۷ تا ۱۰ (سطح دو)',
  'سطح سه (کارشناسی ارشد حوزوی)',
  'درس خارج فقه و اصول (سطح چهار)',
  'دوره‌های تخصصی و پژوهشی حوزه',
];

export const SEMINARY_DEGREE_STATUSES = [
  'در حال تحصیل',
  'فارغ‌التحصیل با مدرک رسمی حوزه',
  'دارای مدرک هم‌تراز دانشگاهی',
  'طلبه پژوهشگر یا مدرس حوزه',
];

export const NON_SEMINARY_EDUCATION = [
  'دیپلم و پیش‌دانشگاهی',
  'کاردانی',
  'کارشناسی',
  'کارشناسی ارشد',
  'دکتری تخصصی',
  'آموخته‌های مهارتی و تجربی آزاد',
];

export interface ActivityCategoryOption {
  id: ActivityCategoryId;
  title: string;
  subtitle: string;
  icon: string;
}

export const ACTIVITY_CATEGORIES: ActivityCategoryOption[] = [
  {
    id: 'media_content',
    title: 'تولید محتوای رسانه‌ای',
    subtitle: 'متن، صوت، تصویر، پادکست و کلیپ',
    icon: 'FileText',
  },
  {
    id: 'social_media_mgmt',
    title: 'مدیریت رسانه و شبکه اجتماعی',
    subtitle: 'اداره صفحه، کانال، ادمینی و نشر',
    icon: 'Share2',
  },
  {
    id: 'religious_propagation',
    title: 'تبلیغ و ترویج دینی',
    subtitle: 'تبیین معارف، سخنرانی و پاسخگویی',
    icon: 'BookOpen',
  },
  {
    id: 'teaching_training',
    title: 'تدریس و آموزش',
    subtitle: 'برگزاری کارگاه، دوره و منتورینگ',
    icon: 'GraduationCap',
  },
  {
    id: 'religious_research',
    title: 'پژوهش و مطالعات دینی',
    subtitle: 'تحقیق، تألیف، رصد و تحلیل محتوا',
    icon: 'Search',
  },
  {
    id: 'art_production',
    title: 'هنر و تولید آثار هنری',
    subtitle: 'شعر، داستان، نقاشی، خوشنویسی و نوا',
    icon: 'Palette',
  },
  {
    id: 'film_documentary',
    title: 'فیلم و مستندسازی',
    subtitle: 'کارگردانی، تدوین، فیلمنامه و اجرا',
    icon: 'Film',
  },
  {
    id: 'graphic_design',
    title: 'طراحی و گرافیک',
    subtitle: 'پوستر، هویت بصری، موشن و تصویرسازی',
    icon: 'PenTool',
  },
  {
    id: 'programming_tech',
    title: 'برنامه‌نویسی و فناوری',
    subtitle: 'وب، اپلیکیشن، هوش مصنوعی و امنیت',
    icon: 'Code2',
  },
  {
    id: 'cultural_mgmt',
    title: 'مدیریت فرهنگی',
    subtitle: 'راهبری پروژه، سردبیری و برنامه‌ریزی',
    icon: 'Compass',
  },
  {
    id: 'social_organizational',
    title: 'فعالیت اجتماعی و تشکیلاتی',
    subtitle: 'شبکه‌سازی، رابط نهادها و جریان‌سازی',
    icon: 'Network',
  },
  {
    id: 'executive_support',
    title: 'فعالیت اجرایی و پشتیبانی',
    subtitle: 'هماهنگی، عملیات، تدارکات و پشتیبانی',
    icon: 'Briefcase',
  },
  {
    id: 'group_activity',
    title: 'فعالیت گروهی',
    subtitle: 'همکاری در محفل‌ها، هیئت‌ها و تیم‌ها',
    icon: 'Users',
  },
  {
    id: 'other_activity',
    title: 'سایر فعالیت‌ها',
    subtitle: 'حوزه‌های میان‌رشته‌ای یا نوآورانه',
    icon: 'Layers',
  },
];

export const EXPERIENCE_OPTIONS: Array<{ id: ExperienceDuration; label: string }> = [
  { id: 'under_1', label: 'کمتر از یک سال' },
  { id: '1_to_3', label: '۱ تا ۳ سال' },
  { id: '3_to_5', label: '۳ تا ۵ سال' },
  { id: '5_to_10', label: '۵ تا ۱۰ سال' },
  { id: 'over_10', label: 'بیش از ۱۰ سال' },
];

export const PARTICIPATION_OPTIONS: Array<{ id: ParticipationType; label: string }> = [
  { id: 'individual', label: 'فردی' },
  { id: 'group_member', label: 'عضو یک مجموعه' },
  { id: 'group_leader', label: 'مدیر یا مسئول مجموعه' },
  { id: 'independent', label: 'فعالیت مستقل' },
  { id: 'project_based', label: 'همکاری پروژه‌ای' },
  { id: 'volunteer', label: 'فعالیت داوطلبانه' },
];

export const ENVIRONMENT_OPTIONS: Array<{ id: ActivityEnvironment; label: string }> = [
  { id: 'cyberspace', label: 'فضای مجازی' },
  { id: 'official_media', label: 'رسانه‌های رسمی' },
  { id: 'religious_gatherings', label: 'هیئت و مجموعه‌های دینی' },
  { id: 'educational_centers', label: 'مراکز آموزشی' },
  { id: 'cultural_centers', label: 'مراکز فرهنگی' },
  { id: 'public_social', label: 'فضای عمومی و اجتماعی' },
  { id: 'other_environments', label: 'سایر محیط‌ها' },
];

export const AUDIENCE_OPTIONS: Array<{ id: TargetAudience; label: string }> = [
  { id: 'children_teens', label: 'کودک و نوجوان' },
  { id: 'youth', label: 'جوانان' },
  { id: 'family', label: 'خانواده' },
  { id: 'general_public', label: 'عموم مردم' },
  { id: 'seminary_scholars', label: 'طلاب و روحانیون' },
  { id: 'cultural_media_activists', label: 'فعالان فرهنگی و رسانه‌ای' },
  { id: 'managers_officials', label: 'مدیران و مسئولان' },
  { id: 'other_groups', label: 'سایر گروه‌ها' },
];

export const OUTPUT_PRESETS: string[] = [
  'تولید یک مجموعه محتوایی',
  'برگزاری دوره آموزشی',
  'راه‌اندازی رسانه',
  'اجرای پروژه فرهنگی',
  'انتشار کتاب یا اثر',
  'تربیت نیرو',
  'توسعه یک مجموعه',
];

export const WRITING_PROMPTS: Array<{ label: string; snippet: string }> = [
  {
    label: 'نوع محتوا و قالب کار',
    snippet: 'بیشتر در قالب ویدئوی کوتاه، یادداشت تحلیلی و موشن‌گرافیک تولید محتوا می‌کنم. ',
  },
  {
    label: 'نقش در تیم یا مجموعه',
    snippet: 'در یک گروه رسانه‌ای مسئولیت ایده‌پردازی، تدوین نهایی و هماهنگی انتشار را برعهده دارم. ',
  },
  {
    label: 'موضوعات دینی و مخاطب',
    snippet: 'تمرکز اصلی کارم پاسخگویی به شبهات روز و تبیین معارف اسلامی برای نسل جوان و خانواده است. ',
  },
  {
    label: 'تجربه آموزش یا پژوهش',
    snippet: 'علاوه بر تولید، سابقه برگزاری کارگاه‌های آموزشی سواد رسانه و پژوهش در موضوعات فرهنگی دارم. ',
  },
];

export const SKILL_LEVEL_LABELS: Record<SkillLevel, string> = {
  familiar: 'آشنایی',
  beginner: 'مقدماتی',
  intermediate: 'متوسط',
  advanced: 'پیشرفته',
  professional: 'حرفه‌ای',
};

export const SKILL_LEVEL_ORDER: SkillLevel[] = [
  'familiar',
  'beginner',
  'intermediate',
  'advanced',
  'professional',
];

export const LIFECYCLE_STATUS_META: Record<
  UserLifecycleStatus,
  { label: string; tone: 'neutral' | 'petrol' | 'turquoise' | 'amber' }
> = {
  initial_info: { label: 'اطلاعات اولیه', tone: 'neutral' },
  activity_registered: { label: 'فعالیت ثبت‌شده', tone: 'petrol' },
  role_suggested: { label: 'نقش پیشنهادشده', tone: 'turquoise' },
  role_selected: { label: 'نقش انتخاب‌شده', tone: 'petrol' },
  ready_for_review: { label: 'آماده ارسال برای بررسی', tone: 'turquoise' },
  pending_review: { label: 'در انتظار بررسی', tone: 'amber' },
  approved: { label: 'تأییدشده', tone: 'turquoise' },
  needs_revision: { label: 'نیازمند اصلاح', tone: 'amber' },
};
