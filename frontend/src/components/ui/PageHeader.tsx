import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** Primary page heading. */
  title: string;
  /** Optional supporting summary displayed beneath the title. */
  description?: string;
  /** Optional eyebrow badge rendered above the title. */
  badge?: ReactNode;
  /** Optional action button or group aligned on the right on larger screens. */
  actions?: ReactNode;
  /** Retained for backward prop compatibility across routes. */
  tone?: 'light' | 'navy';
  /** Additional wrapper classes. */
  className?: string;
}

/**
 * Quiet-futuristic editorial masthead with restrained glassmorphism, hairline borders,
 * subtle cyan/violet ambient glow, and clear visual hierarchy.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
  className = '',
}: PageHeaderProps) {
  return (
    <header
      className={[
        'relative overflow-hidden rounded-panel border border-white/[0.09] bg-[#0D1526]/90 px-5 py-6 shadow-card backdrop-blur-md sm:px-8 sm:py-7',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 h-56 w-56 rounded-full bg-cyan-400/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-12 h-44 w-44 rounded-full bg-violet-500/10 blur-3xl"
      />

      <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2.5">
          {badge && <div>{badge}</div>}
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-50 sm:text-page-title">
            {title}
          </h1>
          {description && (
            <p className="max-w-2xl text-body leading-relaxed text-slate-300">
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
    </header>
  );
}
