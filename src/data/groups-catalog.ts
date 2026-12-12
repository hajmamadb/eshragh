import { PlatformChannelType } from '../types/activity';
import { ExploreActivityItem } from './explore-activities';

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
  headerDataUrl?: string | null;
  avatarDataUrl?: string | null;
}

let databaseGroupsCache: GroupProfile[] = [];

function normalizePersianGroupKey(raw: string): string {
  return String(raw || '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\s+/g, ' ')
    .trim();
}

export function setDatabaseGroupsCatalog(groups: GroupProfile[]): void {
  databaseGroupsCache = Array.isArray(groups) ? groups : [];
}

export function getDatabaseGroupsCatalog(): GroupProfile[] {
  return databaseGroupsCache;
}

export function resolveGroupProfile(groupName: string): GroupProfile {
  const cleanName = normalizePersianGroupKey(groupName) || 'گروه کنشگری اشراق';
  const found = databaseGroupsCache.find(
    (g) => normalizePersianGroupKey(g.name) === cleanName
  );
  if (found) return found;

  const isOfficial = /اتحادیه|نهضت|شبکه|قرارگاه|بنیاد|مؤسسه|موسسه|سازمان|مرکز/.test(cleanName);
  const words = cleanName.split(' ').filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0] || ''}${words[1][0] || ''}`
      : cleanName.slice(0, 2) || 'گر';
  const slug = cleanName
    .split('')
    .reduce((acc, ch) => ((acc * 31 + ch.charCodeAt(0)) >>> 0) % 99999, 17);

  return {
    id: `grp-${slug}`,
    name: cleanName,
    handle: `eshragh_grp_${slug}`,
    entityKind: isOfficial ? 'official_org' : 'group',
    typeLabel: isOfficial ? 'تشکل رسمی · ثبت‌شده در دیتابیس' : 'گروه کنشگری رسانه‌ای',
    initials,
    tagline: 'مجموعه هم‌افزایی ثبت‌شده در دیتابیس سامانه اشراق',
    description: `اطلاعات اعضا و فعالیت‌های مجموعه «${cleanName}» به‌صورت زنده از دیتابیس مرکزی سامانه اشراق بارگذاری می‌شود.`,
    province: 'سراسری',
    city: 'سراسری',
    establishedYear: '۱۴۰۴',
    verified: false,
    membersCount: 0,
    activeProjectsCount: 0,
    coordinator: {
      fullName: 'دبیرخانه مجموعه',
      username: `eshragh_grp_${slug}`,
      initials,
      role: 'هماهنگ‌کننده مجموعه',
    },
    focusAreas: ['هم‌افزایی رسانه‌ای'],
    officialChannels: [],
    initiatives: [],
    featuredMembers: [],
    relatedActivities: [],
    headerDataUrl: null,
    avatarDataUrl: null,
  };
}
