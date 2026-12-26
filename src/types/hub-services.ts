export type HubServiceKind = 'space' | 'service';

export type HubServiceStatus = 'active' | 'full' | 'inactive';

export type HubServiceRequestStatus = 'pending' | 'approved' | 'rejected';

export type HubServiceCategoryKey =
  | 'spaces'
  | 'loan'
  | 'web_design'
  | 'hosting'
  | 'financial_support'
  | 'media_services'
  | 'legal_services'
  | 'other';

export interface HubServiceCategoryOption {
  key: HubServiceCategoryKey;
  label: string;
  defaultKind: HubServiceKind;
}

export const HUB_SERVICE_CATEGORIES: HubServiceCategoryOption[] = [
  { key: 'spaces', label: 'رزرو فضاها', defaultKind: 'space' },
  { key: 'loan', label: 'وام', defaultKind: 'service' },
  { key: 'web_design', label: 'طراحی و توسعه سایت', defaultKind: 'service' },
  { key: 'hosting', label: 'هاست و میزبانی', defaultKind: 'service' },
  { key: 'financial_support', label: 'حمایت مالی', defaultKind: 'service' },
  { key: 'media_services', label: 'خدمات رسانه‌ای', defaultKind: 'service' },
  { key: 'legal_services', label: 'خدمات حقوقی', defaultKind: 'service' },
  { key: 'other', label: 'سایر خدمات', defaultKind: 'service' },
];

export function getHubServiceCategoryLabel(key: string): string {
  return HUB_SERVICE_CATEGORIES.find((c) => c.key === key)?.label || 'سایر خدمات';
}

export interface HubServiceItem {
  id: string;
  title: string;
  kind: HubServiceKind;
  category: HubServiceCategoryKey;
  description: string;
  costPoints: number;
  costPrefix?: string; // e.g. 'از ' for 'از ۱۰ بها'
  capacityLabel?: string; // e.g. '۱۳ نفر'
  tags: string[];
  equipmentOptions: string[];
  deliveryEstimate?: string; // e.g. 'حدود ۱ روز کاری'
  addonNote?: string; // e.g. 'دارای ۱ گزینه و افزونه تکمیلی'
  status: HubServiceStatus;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface HubServiceRequest {
  id: string;
  serviceId: string;
  serviceTitle: string;
  serviceKind: HubServiceKind;
  userId: string;
  userFullName: string;
  userPhone: string;
  selectedOptions: string[];
  preferredSchedule?: string;
  notes: string;
  status: HubServiceRequestStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}
