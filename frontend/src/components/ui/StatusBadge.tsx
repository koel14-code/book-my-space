import type { SpaceStatus } from '@/types/space';

export type BookingStatus =
  | 'Pending Approval'
  | 'Confirmed'
  | 'Rejected'
  | 'Cancelled';

export type BadgeStatus = SpaceStatus | BookingStatus;

export interface StatusBadgeProps {
  /** Current availability or booking approval status to display. */
  status: BadgeStatus;
  /** Badge size preset. */
  size?: 'sm' | 'md';
  /** Displays a semantic status indicator dot alongside the label. */
  showDot?: boolean;
  /** Additional utility classes. */
  className?: string;
}

interface StatusStyleConfig {
  badge: string;
  dot: string;
}

const statusStyleMap: Record<BadgeStatus, StatusStyleConfig> = {
  Available: {
    badge: 'border-green-200/90 bg-green-50/90 text-success',
    dot: 'bg-success',
  },
  Approved: {
    badge: 'border-emerald-200/90 bg-emerald-50/90 text-success',
    dot: 'bg-success',
  },
  Confirmed: {
    badge: 'border-green-200/90 bg-green-50/90 text-success',
    dot: 'bg-success',
  },
  Pending: {
    badge: 'border-amber-200/90 bg-amber-50/90 text-amber-700',
    dot: 'bg-warning',
  },
  'Pending Approval': {
    badge: 'border-amber-200/90 bg-amber-50/90 text-amber-700',
    dot: 'bg-warning',
  },
  'Under Maintenance': {
    badge: 'border-orange-200/90 bg-orange-50/90 text-orange-700',
    dot: 'bg-warning',
  },
  Occupied: {
    badge: 'border-red-200/90 bg-red-50/90 text-danger',
    dot: 'bg-danger',
  },
  Rejected: {
    badge: 'border-red-200/90 bg-red-50/90 text-danger',
    dot: 'bg-danger',
  },
  Cancelled: {
    badge: 'border-slate-300/90 bg-slate-100 text-muted',
    dot: 'bg-muted',
  },
};

const sizeMap: Record<'sm' | 'md', string> = {
  sm: 'px-2.5 py-0.5 text-[11px]',
  md: 'px-3 py-1 text-caption',
};

/**
 * Semantic status pill communicating space availability or booking approval state.
 */
export function StatusBadge({
  status,
  size = 'md',
  showDot = true,
  className = '',
}: StatusBadgeProps) {
  const styles = statusStyleMap[status];

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-pill border font-semibold whitespace-nowrap',
        styles.badge,
        sizeMap[size],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showDot && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`}
          aria-hidden="true"
        />
      )}
      <span>{status}</span>
    </span>
  );
}
