import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  MinusCircle,
  ShieldCheck,
} from 'lucide-react';

export type D4StatusVariant = 'green' | 'yellow' | 'red' | 'gray' | 'blue' | 'gold';

interface D4StatusChipProps {
  status: D4StatusVariant;
  label: string;
  compact?: boolean;
}

const D4_STYLES: Record<
  D4StatusVariant,
  { container: string; Icon: React.ElementType; iconClass: string }
> = {
  green: {
    container: 'bg-ui-green-soft text-status-green border-status-green/25',
    Icon: ShieldCheck,
    iconClass: 'text-status-green',
  },
  yellow: {
    container: 'bg-ui-yellow-soft text-brand-text border-status-yellow/60',
    Icon: Clock,
    iconClass: 'text-brand-gold',
  },
  red: {
    container: 'bg-ui-red-soft text-status-red border-status-red/25',
    Icon: AlertCircle,
    iconClass: 'text-status-red',
  },
  gray: {
    container: 'bg-ui-gray-soft text-status-gray border-status-gray/25',
    Icon: MinusCircle,
    iconClass: 'text-status-gray',
  },
  blue: {
    container: 'bg-ui-blue-soft text-brand-primary border-status-blue/35',
    Icon: Info,
    iconClass: 'text-status-blue',
  },
  gold: {
    container: 'bg-ui-gold-soft text-brand-gold border-brand-gold/30',
    Icon: CheckCircle2,
    iconClass: 'text-brand-gold',
  },
};

/**
 * Rule #3 (WCAG AA & D4 Status): Color is NEVER the sole channel of meaning;
 * every status indicator pairs an icon and an explicit Persian text label.
 */
export const D4StatusChip: React.FC<D4StatusChipProps> = ({
  status,
  label,
  compact = false,
}) => {
  const { container, Icon, iconClass } = D4_STYLES[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[8px] border font-medium whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${container}`}
    >
      <Icon className={`h-3.5 w-3.5 shrink-0 ${iconClass}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
