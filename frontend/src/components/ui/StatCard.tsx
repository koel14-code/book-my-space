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
    icon: 'bg-violet-500/15 text-violet-300 ring-violet-400/25',
    bar: 'bg-violet-400/70',
  },
  primary: {
    icon: 'bg-cyan-400/12 text-cyan-300 ring-cyan-400/25',
    bar: 'bg-cyan-400/80',
  },
  success: {
    icon: 'bg-emerald-400/12 text-emerald-300 ring-emerald-400/25',
    bar: 'bg-emerald-400/80',
  },
  warning: {
    icon: 'bg-amber-400/12 text-amber-300 ring-amber-400/25',
    bar: 'bg-amber-400/80',
  },
  neutral: {
    icon: 'bg-white/[0.06] text-slate-300 ring-white/10',
    bar: 'bg-slate-500/60',
  },
};

/**
 * Compact graphite KPI card with thin border and semantic accent indicator.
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
        'relative overflow-hidden rounded-card border border-white/[0.08] bg-[#0D1526] p-card shadow-card transition-all ease-ui hover:border-cyan-400/30 hover:bg-[#111C31]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-px ${styles.bar}`}
      />
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="truncate text-caption font-semibold uppercase tracking-wider text-slate-400">
            {label}
          </p>
          <p className="tabular-nums text-2xl font-bold tracking-tight text-slate-50 sm:text-[1.75rem]">
            {value}
          </p>
          {subtitle && (
            <p className="truncate text-[11px] text-slate-400">{subtitle}</p>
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
