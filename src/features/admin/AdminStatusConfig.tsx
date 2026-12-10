import React from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Globe,
  IdCard,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  AdminVerificationStage,
  AdminVerificationStatus,
} from '../../types/admin';

export interface AdminStatusMeta {
  id: AdminVerificationStatus;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  iconColorClass: string;
  textColorClass: string;
  activeSurfaceClass: string;
  activeBorderClass: string;
  hoverSurfaceClass: string;
  barColorClass: string;
}

export const ADMIN_STATUS_ORDER: AdminVerificationStatus[] = [
  'pending',
  'verified',
  'unverified',
  'rejected',
];

export const ADMIN_STATUS_CONFIG: Record<AdminVerificationStatus, AdminStatusMeta> = {
  verified: {
    id: 'verified',
    label: 'احراز شده',
    shortLabel: 'تأیید',
    description: 'مستندات و شواهد به‌طور کامل توسط کارشناس تأیید شده است.',
    icon: CheckCircle2,
    iconColorClass: 'text-[#16A34A]',
    textColorClass: 'text-[#15803D]',
    activeSurfaceClass: 'bg-[#ECFDF5]',
    activeBorderClass: 'border-[#16A34A]',
    hoverSurfaceClass: 'hover:bg-[#ECFDF5] hover:text-[#15803D]',
    barColorClass: 'bg-[#16A34A]',
  },
  pending: {
    id: 'pending',
    label: 'در انتظار احراز',
    shortLabel: 'انتظار',
    description: 'در صف بررسی و تصمیم‌گیری کارشناس قرار دارد.',
    icon: Clock,
    iconColorClass: 'text-[#EAB308]',
    textColorClass: 'text-[#A16207]',
    activeSurfaceClass: 'bg-[#FEFCE8]',
    activeBorderClass: 'border-[#EAB308]',
    hoverSurfaceClass: 'hover:bg-[#FEFCE8] hover:text-[#A16207]',
    barColorClass: 'bg-[#EAB308]',
  },
  unverified: {
    id: 'unverified',
    label: 'عدم احراز',
    shortLabel: 'عدم احراز',
    description: 'شواهد یا مدارک فعلی برای احراز کافی نبوده و نیازمند تکمیل است.',
    icon: AlertTriangle,
    iconColorClass: 'text-[#EA580C]',
    textColorClass: 'text-[#C2410C]',
    activeSurfaceClass: 'bg-[#FFF7ED]',
    activeBorderClass: 'border-[#EA580C]',
    hoverSurfaceClass: 'hover:bg-[#FFF7ED] hover:text-[#C2410C]',
    barColorClass: 'bg-[#EA580C]',
  },
  rejected: {
    id: 'rejected',
    label: 'رد شده',
    shortLabel: 'رد شده',
    description: 'درخواست به دلیل مغایرت یا عدم انطباق با ضوابط رد شده است.',
    icon: XCircle,
    iconColorClass: 'text-[#DC2626]',
    textColorClass: 'text-[#B91C1C]',
    activeSurfaceClass: 'bg-[#FEF2F2]',
    activeBorderClass: 'border-[#DC2626]',
    hoverSurfaceClass: 'hover:bg-[#FEF2F2] hover:text-[#B91C1C]',
    barColorClass: 'bg-[#DC2626]',
  },
};

export interface AdminStageMeta {
  id: AdminVerificationStage;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const ADMIN_STAGE_ORDER: AdminVerificationStage[] = [
  'identity',
  'ownership',
  'roles',
  'skills',
];

export const ADMIN_STAGE_CONFIG: Record<AdminVerificationStage, AdminStageMeta> = {
  identity: {
    id: 'identity',
    label: 'احراز هویت',
    shortLabel: 'هویت',
    icon: IdCard,
  },
  ownership: {
    id: 'ownership',
    label: 'احراز مالکیت',
    shortLabel: 'مالکیت',
    icon: Globe,
  },
  roles: {
    id: 'roles',
    label: 'احراز نقش‌ها',
    shortLabel: 'نقش‌ها',
    icon: Award,
  },
  skills: {
    id: 'skills',
    label: 'احراز مهارت‌ها',
    shortLabel: 'مهارت‌ها',
    icon: Wrench,
  },
};

export const AdminStatusDisplay: React.FC<{
  status: AdminVerificationStatus;
  compact?: boolean;
}> = ({ status, compact = false }) => {
  const cfg = ADMIN_STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 font-bold ${
        compact ? 'text-xs' : 'text-[13px]'
      } ${cfg.textColorClass}`}
    >
      <Icon className={`${compact ? 'h-4 w-4' : 'h-4.5 w-4.5'} shrink-0 ${cfg.iconColorClass}`} />
      <span>{cfg.label}</span>
    </span>
  );
};

interface AdminQuickStatusButtonsProps {
  currentStatus: AdminVerificationStatus;
  onSelect: (nextStatus: AdminVerificationStatus) => void;
  size?: 'sm' | 'md';
  showLabels?: boolean;
  ariaGroupLabel?: string;
}

export const AdminQuickStatusButtons: React.FC<AdminQuickStatusButtonsProps> = ({
  currentStatus,
  onSelect,
  size = 'sm',
  showLabels = false,
  ariaGroupLabel = 'تغییر وضعیت احراز',
}) => {
  const buttonOrder: AdminVerificationStatus[] = [
    'verified',
    'pending',
    'unverified',
    'rejected',
  ];

  return (
    <div
      role="group"
      aria-label={ariaGroupLabel}
      className={
        showLabels
          ? 'grid grid-cols-2 gap-2'
          : 'inline-flex items-center gap-1 rounded-[10px] border border-ui-border bg-ui-subtle/70 p-1'
      }
    >
      {buttonOrder.map((statusKey) => {
        const cfg = ADMIN_STATUS_CONFIG[statusKey];
        const Icon = cfg.icon;
        const isActive = currentStatus === statusKey;

        if (showLabels) {
          return (
            <button
              key={statusKey}
              type="button"
              onClick={() => onSelect(statusKey)}
              aria-pressed={isActive}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-[10px] border px-3 text-xs font-bold whitespace-nowrap transition-all duration-150 ${
                isActive
                  ? `${cfg.activeSurfaceClass} ${cfg.activeBorderClass} ${cfg.textColorClass} shadow-xs`
                  : `border-ui-border bg-brand-surface text-brand-text ${cfg.hoverSurfaceClass}`
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${cfg.iconColorClass}`} />
              <span>{cfg.label}</span>
            </button>
          );
        }

        return (
          <button
            key={statusKey}
            type="button"
            title={cfg.label}
            aria-label={cfg.label}
            aria-pressed={isActive}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(statusKey);
            }}
            className={`flex items-center justify-center rounded-[8px] border transition-all duration-150 ${
              size === 'sm' ? 'h-9 w-9 sm:h-8 sm:w-8' : 'h-10 w-10'
            } ${
              isActive
                ? `${cfg.activeSurfaceClass} ${cfg.activeBorderClass} shadow-xs`
                : `border-transparent bg-transparent opacity-65 hover:opacity-100 ${cfg.hoverSurfaceClass}`
            }`}
          >
            <Icon
              className={`${size === 'sm' ? 'h-4 w-4' : 'h-4.5 w-4.5'} shrink-0 ${
                cfg.iconColorClass
              }`}
              strokeWidth={isActive ? 2.4 : 2}
            />
          </button>
        );
      })}
    </div>
  );
};
