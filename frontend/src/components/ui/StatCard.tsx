import type { LucideIcon } from 'lucide-react';

export type StatCardTone = 'navy' | 'primary' | 'success' | 'warning' | 'neutral';

export interface StatCardProps {
  /** Metric label displayed beneath or beside the count. */
  label: string;
  /** Numeric or formatted count value. */
  value: number | string;
  /** Lucide icon representing the metric. */
  icon: LucideIcon;
  /** Semantic color accent for the icon badge. */
  tone?: StatCardTone;
  /** Optional supporting caption beneath the metric value. */
  subtitle?: string;
  /** Additional container classes. */
  className?: string;
}

const toneClasses: Record<StatCardTone, { icon: string; bar: string }> = {
  navy: {
    icon: 'bg-navy/5 text-navy ring-navy/15',
    bar: 'bg-navy',
  },
  primary: {
    icon: 'bg-blue-50 text-primary ring-blue-200/70',
    bar: 'bg-primary',
  },
  success: {
    icon: 'bg-green-50 text-success ring-green-200',
    bar: 'bg-success',
  },
  warning: {
    icon: 'bg-amber-50 text-amber-700 ring-amber-200',
    bar: 'bg-warning',
  },
  neutral: {
    icon: 'bg-slate-100 text-muted ring-slate-200',
    bar: 'bg-slate-400',
  },
};

/**
 * Compact KPI summary card for dashboard metric highlights.
 */
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = 'primary',
  subtitle,
  className = '',
}: StatCardProps) {
  const styles = toneClasses[tone];

  return (
    <div
      className={[
        'relative overflow-hidden rounded-card border border-border bg-white p-card shadow-card transition-all ease-ui hover:border-primary/25 hover:shadow-card-hover',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-0.5 ${styles.bar}`}
      />
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-caption font-semibold uppercase tracking-wide text-muted">
            {label}
          </p>
          <p className="tabular-nums text-2xl font-bold tracking-tight text-navy sm:text-[1.75rem]">
            {value}
          </p>
          {subtitle && (
            <p className="truncate text-[11px] text-muted">{subtitle}</p>
          )}
        </div>
        <span
          className={[
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1',
            styles.icon,
          ].join(' ')}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
}
