import { ProfileActivityCard } from '../types/activity';

export type ExploreFilterId =
  | 'all'
  | 'content_tabyin'
  | 'design_motion'
  | 'film_podcast'
  | 'tech_media'
  | 'family_kids'
  | 'campaign_org'
  | 'saved';

export interface ExploreFilterOption {
  id: ExploreFilterId;
  label: string;
}

export const EXPLORE_FILTERS: ExploreFilterOption[] = [
  { id: 'all', label: 'همه فعالیت‌ها' },
  { id: 'content_tabyin', label: 'تولید محتوا و تبیین' },
  { id: 'design_motion', label: 'گرافیک و موشن' },
  { id: 'film_podcast', label: 'فیلم و پادکست' },
  { id: 'tech_media', label: 'فناوری و رسانه' },
  { id: 'family_kids', label: 'خانواده و کودک' },
  { id: 'campaign_org', label: 'پویش و تشکیلات' },
  { id: 'saved', label: 'نشان‌شده‌ها' },
];

export interface SynergyRequester {
  id: string;
  fullName: string;
  initials: string;
  tone: 'primary' | 'tertiary' | 'gold' | 'green';
}

export interface ExploreComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface ExploreActivityItem {
  id: string;
  ownerFullName: string;
  ownerIdentityVerified?: boolean;
  ownerUsername: string;
  ownerInitials: string;
  ownerAvatarDataUrl?: string;
  ownerProvince: string;
  ownerCity: string;
  ownerGroup: string;
  followersCount: number;
  filterGroups: ExploreFilterId[];
  synergyRequesters: SynergyRequester[];
  initialComments: ExploreComment[];
  initialRating: number;
  initialRatingsCount: number;
  isOwnActivity?: boolean;
  card: ProfileActivityCard;
}

/**
 * All mock/sample community accounts have been removed.
 * Explore, Admin Verification, and Direct Messages now operate exclusively on
 * real users and published activities stored in the server SQLite database.
 */
export const COMMUNITY_EXPLORE_ACTIVITIES: ExploreActivityItem[] = [];
