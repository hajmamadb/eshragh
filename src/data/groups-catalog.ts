import { PlatformChannelType } from '../types/activity';
import { COMMUNITY_EXPLORE_ACTIVITIES, ExploreActivityItem } from './explore-activities';

export interface GroupChannel {
  id: string;
  platform: PlatformChannelType;
  platformLabel: string;
  title: string;
  url: string;
  handleOrDomain: string;
}

export interface GroupInitiative {
  id: string;
  title: string;
  status: 'active' | 'recruiting' | 'completed';
  statusLabel: string;
  summary: string;
  participantsCount: number;
}

export interface GroupMemberSummary {
  username: string;
  fullName: string;
  initials: string;
  role: string;
  city: string;
  isCommunityProfile: boolean;
}

export type GroupEntityKind = 'group' | 'official_org';

export interface GroupProfile {
  id: string;
  name: string;
  handle: string;
  entityKind: GroupEntityKind;
  typeLabel: string;
  initials: string;
  tagline: string;
  description: string;
  province: string;
  city: string;
  establishedYear: string;
  verified: boolean;
  membersCount: number;
  activeProjectsCount: number;
  coordinator: {
    fullName: string;
    username: string;
    initials: string;
    role: string;
  };
  focusAreas: string[];
  officialChannels: GroupChannel[];
  initiatives: GroupInitiative[];
  featuredMembers: GroupMemberSummary[];
  relatedActivities: ExploreActivityItem[];
}

type GroupSeedEntry = Omit<GroupProfile, 'relatedActivities'>;

const GROUP_SEEDS: GroupSeedEntry[] = [
  {
    id: 'grp-eshragh-network',
    name: 'شبکه کنشگری رسانه‌ای اشراق',
    handle: 'eshragh_network',
    entityKind: 'official_org',
    typeLabel: 'تشکل رسمی · شبکه سراسری کنشگری',
    initials: 'شا',
    tagline: 'هم‌افزایی کنشگران دینی، تولیدکنندگان محتوا و رسانه‌های نوین',
    description:
      'شبکه کنشگری رسانه‌ای اشراق بستر رسمی هم‌افزایی، توانمندسازی، احراز هویت حرفه‌ای و اجرای پویش‌های مشترک رسانه‌ای میان فعالان دینی و فرهنگی سراسر کشور است.',
    province: 'قم',
    city: 'قم',
    establishedYear: '۱۴۰۰',
    verified: true,
    membersCount: 1280,
    activeProjectsCount: 14,
    coordinator: {
      fullName: 'حجت‌الاسلام سید محمدمهدی حسینی',
      username: 'mahdi_tabyin',
      initials: 'مح',
      role: 'دبیرخانه شبکه اشراق',
    },
    focusAreas: ['هم‌افزایی رسانه‌ای', 'تبیین معارف', 'سواد رسانه', 'پویش‌های مناسبتی'],
    officialChannels: [
      {
        id: 'ch-eshragh-eitaa',
        platform: 'eitaa',
        platformLabel: 'ایتا',
        title: 'کانال رسمی شبکه اشراق',
        url: 'https://eitaa.com/eshragh_network',
        handleOrDomain: '@eshragh_network',
      },
      {
        id: 'ch-eshragh-web',
        platform: 'website',
        platformLabel: 'وب‌سایت',
        title: 'پایگاه رسمی شبکه اشراق',
        url: 'https://eshragh.ir',
        handleOrDomain: 'eshragh.ir',
      },
    ],
    initiatives: [
      {
        id: 'init-eshragh-1',
        title: 'پویش سراسری روایت امید و معارف نوین',
        status: 'active',
        statusLabel: 'در حال اجرا',
        summary: 'تولید هماهنگ ویدئوهای یک‌دقیقه‌ای و یادداشت‌های کوتاه با مشارکت رسانه‌های عضو.',
        participantsCount: 185,
      },
      {
        id: 'init-eshragh-2',
        title: 'کارگروه هم‌رسانی و تبادل مخاطب کانال‌های دینی',
        status: 'recruiting',
        statusLabel: 'پذیرش عضو جدید',
        summary: 'شبکه‌سازی میان کانال‌های احرازشده ایتا و بله برای رشد ارگانیک مخاطبان.',
        participantsCount: 94,
      },
    ],
    featuredMembers: [
      {
        username: 'mahdi_tabyin',
        fullName: 'سید محمدمهدی حسینی',
        initials: 'مح',
        role: 'تولیدکننده محتوای دینی',
        city: 'قم',
        isCommunityProfile: true,
      },
      {
        username: 'noornegar_studio',
        fullName: 'فاطمه زارعی',
        initials: 'فز',
        role: 'طراح گرافیک و موشن',
        city: 'تهران',
        isCommunityProfile: true,
      },
    ],
  },
  {
    id: 'grp-cyberspace-assembly',
    name: 'مجمع فعالان فضای مجازی',
    handle: 'majma_faza',
    entityKind: 'group',
    typeLabel: 'گروه · مجمع تخصصی',
    initials: 'مف',
    tagline: 'گردهمایی مدیران کانال‌ها، ادمین‌ها و کنشگران فضای مجازی',
    description:
      'مجمع فعالان فضای مجازی با هدف هماهنگی جریان‌های رسانه‌ای مردمی، آموزش مهارت‌های رشد کانال و پشتیبانی فنی و محتوایی از مدیران رسانه‌های اجتماعی فعالیت می‌کند.',
    province: 'تهران',
    city: 'تهران',
    establishedYear: '۱۳۹۸',
    verified: true,
    membersCount: 860,
    activeProjectsCount: 9,
    coordinator: {
      fullName: 'امیرحسین رضایی',
      username: 'fajr_mediatech',
      initials: 'ار',
      role: 'دبیر اجرایی مجمع',
    },
    focusAreas: ['مدیریت شبکه‌های اجتماعی', 'رصد و تحلیل روندها', 'آموزش ادمین', 'پویش‌های مردمی'],
    officialChannels: [
      {
        id: 'ch-majma-eitaa',
        platform: 'eitaa',
        platformLabel: 'ایتا',
        title: 'کانال مجمع فعالان فضای مجازی',
        url: 'https://eitaa.com/majma_faza',
        handleOrDomain: '@majma_faza',
      },
      {
        id: 'ch-majma-bale',
        platform: 'bale',
        platformLabel: 'بله',
        title: 'دبیرخانه مجمع در بله',
        url: 'https://ble.ir/majma_faza',
        handleOrDomain: '@majma_faza',
      },
    ],
    initiatives: [
      {
        id: 'init-majma-1',
        title: 'دوره کاربردی الگوریتم و رشد ارگانیک پیام‌رسان‌های بومی',
        status: 'recruiting',
        statusLabel: 'پذیرش عضو جدید',
        summary: 'کارگاه هفتگی تحلیل نرخ تعامل و بهینه‌سازی ساختار انتشار برای ادمین‌ها.',
        participantsCount: 142,
      },
      {
        id: 'init-majma-2',
        title: 'اطلس جامع رسانه‌های فعال استانی',
        status: 'active',
        statusLabel: 'در حال اجرا',
        summary: 'شناسایی و دسته‌بندی تخصصی کانال‌ها و صفحات مردمی در ۳۱ استان.',
        participantsCount: 78,
      },
    ],
    featuredMembers: [
      {
        username: 'fajr_mediatech',
        fullName: 'امیرحسین رضایی',
        initials: 'ار',
        role: 'متخصص فناوری رسانه',
        city: 'تهران',
        isCommunityProfile: true,
      },
    ],
  },
  {
    id: 'grp-digital-content-movement',
    name: 'نهضت تولید محتوای دیجیتال',
    handle: 'nehzat_digital',
    entityKind: 'official_org',
    typeLabel: 'تشکل رسمی · نهضت مردمی تولید محتوا',
    initials: 'نت',
    tagline: 'پرورش تیم‌های خلاق گرافیک، موشن، پادکست و ویدئو',
    description:
      'نهضت تولید محتوای دیجیتال شبکه‌ای از تیم‌های جوان و تخصصی در حوزه گرافیک، موشن‌گرافی، ویدئوی کوتاه و ابزارهای نوین تولید محتواست که به‌صورت رویدادمحور و پروژه‌ای فعالیت می‌کند.',
    province: 'تهران',
    city: 'تهران',
    establishedYear: '۱۳۹۹',
    verified: true,
    membersCount: 940,
    activeProjectsCount: 11,
    coordinator: {
      fullName: 'فاطمه زارعی',
      username: 'noornegar_studio',
      initials: 'فز',
      role: 'هماهنگ‌کننده کارگروه تولید',
    },
    focusAreas: ['موشن‌گرافی', 'طراحی پوستر و اینفوگرافیک', 'تولید ویدئو', 'هوش مصنوعی در رسانه'],
    officialChannels: [
      {
        id: 'ch-nehzat-eitaa',
        platform: 'eitaa',
        platformLabel: 'ایتا',
        title: 'کانال نهضت تولید محتوای دیجیتال',
        url: 'https://eitaa.com/nehzat_digital',
        handleOrDomain: '@nehzat_digital',
      },
      {
        id: 'ch-nehzat-aparat',
        platform: 'aparat',
        platformLabel: 'آپارات',
        title: 'صفحه آثار ویدئویی نهضت',
        url: 'https://aparat.com/nehzat_digital',
        handleOrDomain: 'aparat.com/nehzat_digital',
      },
    ],
    initiatives: [
      {
        id: 'init-nehzat-1',
        title: 'رویداد ۴۸ ساعته تولید بسته‌های گرافیکی و موشن',
        status: 'recruiting',
        statusLabel: 'پذیرش عضو جدید',
        summary: 'رقابت تیمی طراحان و تدوینگران برای تولید محتوای مناسبتی با کیفیت پخش.',
        participantsCount: 210,
      },
    ],
    featuredMembers: [
      {
        username: 'noornegar_studio',
        fullName: 'فاطمه زارعی',
        initials: 'فز',
        role: 'کارگردان هنری و موشن',
        city: 'تهران',
        isCommunityProfile: true,
      },
    ],
  },
  {
    id: 'grp-tabyin-media',
    name: 'گروه رسانه‌ای تبیین',
    handle: 'tabyin_media',
    entityKind: 'group',
    typeLabel: 'گروه رسانه‌ای تخصصی',
    initials: 'گت',
    tagline: 'تولید محتوای مستند، پاسخ به شبهات و روایت معارف روز',
    description:
      'گروه رسانه‌ای تبیین با تمرکز بر پژوهش کاربردی، پاسخگویی مستند به پرسش‌های نسل جوان و تبدیل مفاهیم عمیق دینی به قالب‌های جذاب رسانه‌ای فعالیت می‌کند.',
    province: 'قم',
    city: 'قم',
    establishedYear: '۱۴۰۱',
    verified: true,
    membersCount: 430,
    activeProjectsCount: 7,
    coordinator: {
      fullName: 'سید محمدمهدی حسینی',
      username: 'mahdi_tabyin',
      initials: 'مح',
      role: 'سرپرست محتوایی گروه تبیین',
    },
    focusAreas: ['پاسخ به شبهات', 'رشته‌پست تحلیلی', 'معارف جوان‌پسند', 'مستند کوتاه'],
    officialChannels: [
      {
        id: 'ch-tabyin-eitaa',
        platform: 'eitaa',
        platformLabel: 'ایتا',
        title: 'کانال رسمی گروه رسانه‌ای تبیین',
        url: 'https://eitaa.com/tabyin_media',
        handleOrDomain: '@tabyin_media',
      },
    ],
    initiatives: [
      {
        id: 'init-tabyin-1',
        title: 'بانک پاسخ‌های کوتاه و مستند به پرسش‌های دانشجویی',
        status: 'active',
        statusLabel: 'در حال اجرا',
        summary: 'تدوین و انتشار هفتگی بسته‌های متنی و ویدئویی با ارجاع علمی معتبر.',
        participantsCount: 64,
      },
    ],
    featuredMembers: [
      {
        username: 'mahdi_tabyin',
        fullName: 'سید محمدمهدی حسینی',
        initials: 'مح',
        role: 'پژوهشگر و نویسنده رسانه‌ای',
        city: 'قم',
        isCommunityProfile: true,
      },
    ],
  },
  {
    id: 'grp-cultural-art-union',
    name: 'اتحادیه انجمن‌های فرهنگی و هنری',
    handle: 'farhang_honar_union',
    entityKind: 'official_org',
    typeLabel: 'تشکل رسمی · اتحادیه فرهنگی و هنری',
    initials: 'اف',
    tagline: 'شبکه انجمن‌های ادبی، نمایشی، مستندسازی و هنر دینی',
    description:
      'اتحادیه انجمن‌های فرهنگی و هنری میزبان کانون‌ها، گروه‌های تئاتر، مستندسازان، تصویرگران و نویسندگان فرهنگی است و از تولیدات مشترک و رویدادهای هنری حمایت می‌کند.',
    province: 'مشهد',
    city: 'مشهد',
    establishedYear: '۱۳۹۷',
    verified: true,
    membersCount: 615,
    activeProjectsCount: 8,
    coordinator: {
      fullName: 'سجاد نوری',
      username: 'ravagh_andisheh',
      initials: 'سن',
      role: 'مسئول هماهنگی انجمن‌ها',
    },
    focusAreas: ['هنر و ادبیات دینی', 'مستندسازی', 'کودک و نوجوان', 'رویدادهای فرهنگی'],
    officialChannels: [
      {
        id: 'ch-union-eitaa',
        platform: 'eitaa',
        platformLabel: 'ایتا',
        title: 'کانال اتحادیه انجمن‌های فرهنگی و هنری',
        url: 'https://eitaa.com/farhang_honar_union',
        handleOrDomain: '@farhang_honar_union',
      },
    ],
    initiatives: [
      {
        id: 'init-union-1',
        title: 'جشنواره تولیدات کوتاه روایت‌های بومی و مسجدی',
        status: 'recruiting',
        statusLabel: 'پذیرش عضو جدید',
        summary: 'فراخوان ارسال فیلم کوتاه، پادکست و تصویرسازی با محور فرهنگ بومی.',
        participantsCount: 118,
      },
    ],
    featuredMembers: [],
  },
];

function normalizeGroupKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
}

function buildInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] || ''}${words[1][0] || ''}`;
  }
  return (words[0] || 'تش').slice(0, 2);
}

function slugifyHandle(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return `group_${(hash % 9000) + 1000}`;
}

function inferGroupEntityKind(name: string, verified: boolean): GroupEntityKind {
  const norm = normalizeGroupKey(name);
  if (
    verified &&
    /اتحادیه|نهضت|سازمان|نهاد|قرارگاه|تشکل رسمی|شبکه سراسری|شبکه هم‌افزایی/.test(norm)
  ) {
    return 'official_org';
  }
  return 'group';
}

export function resolveGroupProfile(rawName: string): GroupProfile {
  const name = rawName.trim() || 'گروه و تشکل رسانه‌ای';
  const normalized = normalizeGroupKey(name);

  const matchingExploreActivities = COMMUNITY_EXPLORE_ACTIVITIES.filter(
    (item) => normalizeGroupKey(item.ownerGroup) === normalized
  );

  const exactSeed = GROUP_SEEDS.find((g) => normalizeGroupKey(g.name) === normalized);
  if (exactSeed) {
    const knownUsernames = new Set(exactSeed.featuredMembers.map((m) => m.username));
    const derivedMembers: GroupMemberSummary[] = [...exactSeed.featuredMembers];
    for (const item of matchingExploreActivities) {
      if (!knownUsernames.has(item.ownerUsername)) {
        knownUsernames.add(item.ownerUsername);
        derivedMembers.push({
          username: item.ownerUsername,
          fullName: item.ownerFullName,
          initials: item.ownerInitials,
          role: item.card.detectedRole || item.card.roleHint,
          city: item.ownerCity || item.ownerProvince,
          isCommunityProfile: true,
        });
      }
    }
    return {
      ...exactSeed,
      featuredMembers: derivedMembers,
      relatedActivities: matchingExploreActivities,
    };
  }

  // Build rich profile from community explore activities if this group appears as an ownerGroup
  if (matchingExploreActivities.length > 0) {
    const first = matchingExploreActivities[0];
    const focusSet = new Set<string>();
    const members: GroupMemberSummary[] = [];
    const seenUsers = new Set<string>();
    const channels: GroupChannel[] = [];

    for (const item of matchingExploreActivities) {
      if (!seenUsers.has(item.ownerUsername)) {
        seenUsers.add(item.ownerUsername);
        members.push({
          username: item.ownerUsername,
          fullName: item.ownerFullName,
          initials: item.ownerInitials,
          role: item.card.detectedRole || item.card.roleHint,
          city: item.ownerCity || item.ownerProvince,
          isCommunityProfile: true,
        });
      }
      for (const t of item.card.contentTopics || []) focusSet.add(t);
      for (const env of item.card.environments) {
        if (channels.length < 3) {
          channels.push({
            id: `ch-${env.id}`,
            platform: env.platform,
            platformLabel: env.platformLabel,
            title: env.title,
            url: env.url,
            handleOrDomain: env.handleOrDomain,
          });
        }
      }
    }

    const isVerified = matchingExploreActivities.some((a) =>
      a.card.environments.some((e) => e.verificationStatus === 'verified')
    );
    const inferredKind = inferGroupEntityKind(name, isVerified);

    return {
      id: `grp-${slugifyHandle(name)}`,
      name,
      handle: slugifyHandle(name),
      entityKind: inferredKind,
      typeLabel: inferredKind === 'official_org' ? 'تشکل رسمی رسانه‌ای' : 'گروه رسانه‌ای',
      initials: buildInitials(name),
      tagline: first.card.detectedSpecialty || 'مجموعه هم‌افزای تولید محتوا و کنشگری رسانه‌ای',
      description: `${name} از مجموعه‌های فعال شبکه اشراق در استان ${first.ownerProvince} است که در حوزه ${
        Array.from(focusSet).slice(0, 3).join('، ') || 'تولید محتوای دینی و رسانه‌ای'
      } فعالیت می‌کند.`,
      province: first.ownerProvince,
      city: first.ownerCity,
      establishedYear: '۱۴۰۱',
      verified: isVerified,
      membersCount: 45 + matchingExploreActivities.length * 18,
      activeProjectsCount: Math.max(2, matchingExploreActivities.length + 1),
      coordinator: {
        fullName: first.ownerFullName,
        username: first.ownerUsername,
        initials: first.ownerInitials,
        role: first.card.detectedRole || 'هماهنگ‌کننده گروه',
      },
      focusAreas:
        Array.from(focusSet).slice(0, 5).length > 0
          ? Array.from(focusSet).slice(0, 5)
          : ['تولید محتوای رسانه‌ای', 'هم‌افزایی شبکه‌ای'],
      officialChannels: channels,
      initiatives: matchingExploreActivities.map((item) => ({
        id: `init-${item.id}`,
        title: item.card.title,
        status: 'active',
        statusLabel: 'فعال در شبکه',
        summary: item.card.summary,
        participantsCount: Math.max(8, item.synergyRequesters.length * 4),
      })),
      featuredMembers: members,
      relatedActivities: matchingExploreActivities,
    };
  }

  // Fallback dynamic profile for any user-added custom group/organization name
  return {
    id: `grp-${slugifyHandle(name)}`,
    name,
    handle: slugifyHandle(name),
    entityKind: 'group',
    typeLabel: 'گروه ثبت‌شده توسط عضو',
    initials: buildInitials(name),
    tagline: 'مجموعه هم‌افزا و تشکل رسانه‌ای در شبکه اشراق',
    description: `صفحه اختصاصی «${name}» برای معرفی محورهای فعالیت، هم‌افزایی اعضای گروه و هماهنگی برنامه‌های مشترک در شبکه کنشگری رسانه‌ای اشراق.`,
    province: 'سراسری',
    city: 'سراسری',
    establishedYear: '۱۴۰۳',
    verified: false,
    membersCount: 12,
    activeProjectsCount: 1,
    coordinator: {
      fullName: `دبیرخانه ${name}`,
      username: slugifyHandle(name),
      initials: buildInitials(name),
      role: 'هماهنگ‌کننده تشکل',
    },
    focusAreas: ['کنشگری رسانه‌ای', 'هم‌افزایی گروهی', 'تولید محتوا'],
    officialChannels: [],
    initiatives: [
      {
        id: `init-custom-${slugifyHandle(name)}`,
        title: 'هماهنگی و هم‌افزایی اعضای تشکل',
        status: 'recruiting',
        statusLabel: 'پذیرش عضو جدید',
        summary: 'امکان معرفی اعضا، ثبت رسانه‌های مرتبط و تعریف پویش مشترک در این صفحه.',
        participantsCount: 12,
      },
    ],
    featuredMembers: [],
    relatedActivities: [],
  };
}
