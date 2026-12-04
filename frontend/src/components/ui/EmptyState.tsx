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
 * Centered empty-state panel shown when lists or search queries return no data.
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
        'relative flex flex-col items-center justify-center overflow-hidden rounded-panel border border-dashed border-slate-300/90 bg-white px-6 py-12 text-center shadow-card',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="relative flex items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute h-20 w-20 rounded-full bg-blue-50/80 ring-1 ring-blue-100/70"
        />
        <span className="relative flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-50 to-white text-primary shadow-xs ring-1 ring-blue-200/80">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
      </div>
      <h3 className="mt-5 text-card-title font-semibold text-navy">{heading}</h3>
      <p className="mt-1.5 max-w-md text-body leading-relaxed text-muted">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
