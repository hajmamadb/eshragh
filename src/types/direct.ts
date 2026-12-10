export type DirectFolder = 'primary' | 'synergy' | 'requests';

export type DirectReaction = '❤️' | '👍' | '🤲' | '👏';

export interface DirectMessageAttachment {
  type: 'activity_card' | 'synergy_invite' | 'note_reply';
  title: string;
  subtitle?: string;
  tag?: string;
}

export interface DirectMessageItem {
  id: string;
  sender: 'me' | 'peer' | 'system';
  senderName?: string;
  text: string;
  createdAt: string;
  timestampMs: number;
  reaction?: DirectReaction;
  attachment?: DirectMessageAttachment;
  seen?: boolean;
}

export interface DirectThread {
  id: string;
  peerUsername: string;
  peerFullName: string;
  peerInitials: string;
  peerSubtitle: string;
  peerGroup?: string;
  isVerified?: boolean;
  isOnline?: boolean;
  isGroup?: boolean;
  secondaryInitials?: string;
  folder: DirectFolder;
  isPinned?: boolean;
  isMuted?: boolean;
  unreadCount: number;
  updatedAtLabel: string;
  updatedAtMs: number;
  messages: DirectMessageItem[];
}

export interface DirectNote {
  id: string;
  username: string;
  fullName: string;
  initials: string;
  text: string;
  updatedAtLabel: string;
  isOnline?: boolean;
  isOwn?: boolean;
}

export interface DirectStoreState {
  myNote: string;
  threads: DirectThread[];
  notes: DirectNote[];
}
