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
    badge: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  Approved: {
    badge: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  Confirmed: {
    badge: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  Pending: {
    badge: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    dot: 'bg-amber-400',
  },
  'Pending Approval': {
    badge: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    dot: 'bg-amber-400',
  },
  'Under Maintenance': {
    badge: 'border-violet-400/30 bg-violet-500/12 text-violet-300',
    dot: 'bg-violet-400',
  },
  Occupied: {
    badge: 'border-rose-400/30 bg-rose-500/12 text-rose-300',
    dot: 'bg-rose-400',
  },
  Rejected: {
    badge: 'border-rose-400/30 bg-rose-500/12 text-rose-300',
    dot: 'bg-rose-400',
  },
  Cancelled: {
    badge: 'border-white/15 bg-white/[0.06] text-slate-300',
    dot: 'bg-slate-400',
  },
};

const sizeMap: Record<'sm' | 'md', string> = {
  sm: 'px-2.5 py-0.5 text-[11px]',
  md: 'px-3 py-1 text-caption',
};

/**
 * Semantic status pill communicating availability (mint green), pending (amber),
 * maintenance (subtle violet), or occupied/rejected (rose).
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
