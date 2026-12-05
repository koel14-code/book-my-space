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
  /** Visual style tone: clean light editorial or deep navy masthead. */
  tone?: 'light' | 'navy';
  /** Additional wrapper classes. */
  className?: string;
}

/**
 * Editorial SaaS masthead providing clear typographic hierarchy, eyebrow context, and action controls.
 */
export function PageHeader({
  title,
  description,
  badge,
  actions,
  tone = 'light',
  className = '',
}: PageHeaderProps) {
  const isNavy = tone === 'navy';

  return (
    <header
      className={[
        'relative overflow-hidden rounded-panel border px-5 py-6 shadow-card sm:px-8 sm:py-7',
        isNavy
          ? 'border-navy/25 bg-gradient-to-br from-[#0B132B] via-navy to-[#1E3A8A] text-white'
          : 'border-slate-200/90 bg-white text-navy',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {isNavy ? (
        <div
          aria-hidden="true"
          className="bg-editorial-lines pointer-events-none absolute inset-0 opacity-60"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-48 w-48 rounded-full bg-blue-50/90 blur-2xl"
        />
      )}

      <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-2.5">
          {badge && <div>{badge}</div>}
          <h1
            className={[
              'font-display text-2xl font-extrabold tracking-tight sm:text-page-title',
              isNavy ? 'text-white' : 'text-navy',
            ].join(' ')}
          >
            {title}
          </h1>
          {description && (
            <p
              className={[
                'max-w-2xl text-body leading-relaxed',
                isNavy ? 'text-blue-100/90' : 'text-slate-600',
              ].join(' ')}
            >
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
