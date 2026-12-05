import { ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface CategoryCardProps {
  /** Lucide icon representing the campus space category. */
  icon: LucideIcon;
  /** Category display title. */
  name: string;
  /** Brief description of spaces grouped under this category. */
  description: string;
  /** Optional number of spaces available in this category. */
  itemCount?: number;
  /** Optional click handler making the card an interactive button. */
  onSelect?: () => void;
  /** Additional container classes. */
  className?: string;
}

/**
 * Quiet-futuristic category summary card with graphite surface, cyan/violet icon highlight, and count badge.
 */
export function CategoryCard({
  icon: Icon,
  name,
  description,
  itemCount,
  onSelect,
  className = '',
}: CategoryCardProps) {
  const countLabel =
    typeof itemCount === 'number'
      ? `${itemCount} ${itemCount === 1 ? 'space' : 'spaces'}`
      : null;

  const baseClasses = [
    'group w-full rounded-card border border-white/[0.08] bg-[#0D1526] p-card text-left shadow-card transition-all ease-ui',
    'hover:-translate-y-0.5 hover:border-cyan-400/35 hover:bg-[#111C31] hover:shadow-card-hover',
    onSelect
      ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060B18]'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <div className="flex items-start gap-3.5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cyan-400/12 text-cyan-300 ring-1 ring-cyan-400/25 transition-colors group-hover:bg-cyan-400 group-hover:text-[#04121F]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-body font-semibold text-slate-100 group-hover:text-cyan-300">
            {name}
          </h3>
          <div className="flex shrink-0 items-center gap-1">
            {countLabel && (
              <span className="tabular-nums rounded-pill border border-cyan-400/25 bg-cyan-400/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-300">
                {countLabel}
              </span>
            )}
            {onSelect && (
              <ChevronRight
                className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-300"
                aria-hidden="true"
              />
            )}
          </div>
        </div>
        <p className="text-caption leading-relaxed text-slate-400">
          {description}
        </p>
      </div>
    </div>
  );

  if (onSelect) {
    return (
      <button type="button" onClick={onSelect} className={baseClasses}>
        {content}
      </button>
    );
  }

  return <article className={baseClasses}>{content}</article>;
}
