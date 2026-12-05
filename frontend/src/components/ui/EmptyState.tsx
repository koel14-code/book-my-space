import { Inbox } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  /** Lucide icon displayed inside the empty state emblem. */
  icon?: LucideIcon;
  /** Clear summary heading explaining the empty state. */
  heading: string;
  /** Helpful guidance or next-step context for the user. */
  description: string;
  /** Optional recovery or creation action element (e.g., Button). */
  action?: ReactNode;
  /** Additional container classes. */
  className?: string;
}

/**
 * Centered quiet-futuristic empty-state panel shown when lists or queries return no data.
 */
export function EmptyState({
  icon: Icon = Inbox,
  heading,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={[
        'relative flex flex-col items-center justify-center overflow-hidden rounded-panel border border-dashed border-white/15 bg-[#0D1526]/90 px-6 py-12 text-center shadow-card',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute h-20 w-20 rounded-full bg-cyan-400/10 ring-1 ring-cyan-400/20"
        />
        <span className="relative flex h-13 w-13 items-center justify-center rounded-2xl bg-[#131D33] text-cyan-300 shadow-xs ring-1 ring-cyan-400/30">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
      </div>
      <h3 className="mt-5 text-card-title font-semibold text-slate-100">
        {heading}
      </h3>
      <p className="mt-1.5 max-w-md text-body leading-relaxed text-slate-400">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
