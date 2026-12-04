import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** Primary page heading rendered in navy. */
  title: string;
  /** Optional supporting summary displayed beneath the title. */
  description?: string;
  /** Optional eyebrow badge rendered above the title. */
  badge?: ReactNode;
  /** Optional action button or group aligned on the right on larger screens. */
  actions?: ReactNode;
  /** Additional wrapper classes. */
  className?: string;
}

/**
 * Consistent page header providing title hierarchy, optional summary, and action slots.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <div
      className={[
        'relative overflow-hidden rounded-panel border border-border/90 bg-white px-5 py-5 shadow-card sm:px-7 sm:py-6',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-navy via-primary to-blue-400"
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2">
          {badge && <div>{badge}</div>}
          <h1 className="text-2xl font-bold tracking-tight text-navy sm:text-page-title">
            {title}
          </h1>
          {description && (
            <p className="max-w-2xl text-body leading-relaxed text-muted">
              {description}
            </p>
          )}
        </div>

        {actions && (
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
