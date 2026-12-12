export type FeedbackReportType = 'bug_fix' | 'feature_request';

export type FeedbackReportStatus =
  | 'new'
  | 'in_review'
  | 'in_progress'
  | 'resolved'
  | 'rejected';

export type FeedbackReportPriority = 'low' | 'medium' | 'high' | 'critical';

export type FeedbackTriggerMethod = 'right_click' | 'touch_hold_7s';

export interface FeedbackElementRect {
  x: number;
  y: number;
  width: number;
  height: number;
  clickX: number;
  clickY: number;
}

export interface FeedbackAttachmentRecord {
  id: string;
  reportId: string;
  kind: 'screenshot' | 'extra';
  fileName: string;
  mimeType: string;
  byteSize: number;
  width: number | null;
  height: number | null;
  url: string;
  createdAt: string;
}

export interface FeedbackStatusHistoryItem {
  id: string;
  reportId: string;
  fromStatus: FeedbackReportStatus | null;
  toStatus: FeedbackReportStatus;
  note: string;
  changedBy: string;
  createdAt: string;
}

export interface FeedbackReportItem {
  id: string;
  trackingCode: string;
  reportType: FeedbackReportType;
  status: FeedbackReportStatus;
  priority: FeedbackReportPriority;
  title: string;
  description: string;
  targetCode: string;
  pageKey: string;
  pageTitle: string;
  pageUrl: string;
  moduleName: string;
  componentName: string;
  sectionName: string;
  elementSelector: string;
  elementTag: string;
  elementText: string;
  elementRect: FeedbackElementRect | null;
  triggerMethod: FeedbackTriggerMethod;
  viewportWidth: number;
  viewportHeight: number;
  userAgent: string;
  reporterUserId: string;
  reporterName: string;
  reporterPhone: string;
  reporterRole: string;
  adminNote: string;
  hasScreenshot: boolean;
  screenshotUrl: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackReportDetail extends FeedbackReportItem {
  attachments: FeedbackAttachmentRecord[];
  history: FeedbackStatusHistoryItem[];
}

export interface FeedbackCreatePayload {
  reportType: FeedbackReportType;
  title?: string;
  description: string;
  priority?: FeedbackReportPriority;
  targetCode: string;
  pageKey: string;
  pageTitle: string;
  pageUrl: string;
  moduleName: string;
  componentName: string;
  sectionName: string;
  elementSelector: string;
  elementTag: string;
  elementText: string;
  elementRect: FeedbackElementRect | null;
  triggerMethod: FeedbackTriggerMethod;
  viewportWidth: number;
  viewportHeight: number;
  userAgent?: string;
  reporterUserId?: string;
  reporterName?: string;
  reporterPhone?: string;
  reporterRole?: string;
  screenshotDataUrl?: string | null;
  screenshotWidth?: number;
  screenshotHeight?: number;
}

export interface FeedbackSummaryStats {
  total: number;
  bugCount: number;
  featureCount: number;
  newCount: number;
  inReviewCount: number;
  inProgressCount: number;
  resolvedCount: number;
  rejectedCount: number;
}

export interface DatabaseTableOverview {
  databaseFile: string;
  databaseLabel: string;
  tableName: string;
  rowCount: number;
}

export interface UnifiedDatabaseOverview {
  generatedAt: string;
  totalDatabases: number;
  totalTables: number;
  totalRows: number;
  tables: DatabaseTableOverview[];
}
