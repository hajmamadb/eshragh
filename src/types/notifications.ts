export interface SystemAnnouncement {
  id: string;
  title: string;
  body: string;
  createdBy: string;
  createdAt: string;
  isRead?: boolean;
  readCount?: number;
  audienceMode?: 'all' | 'filtered';
  recipientCount?: number;
  sendViaBale?: boolean;
}
