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
 * Reusable category summary card with icon, title, description, and optional count badge.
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
    'group w-full rounded-card border border-border bg-white p-card text-left shadow-card transition-all ease-ui',
    'hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover',
    onSelect
      ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2'
      : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <div className="flex items-start gap-3.5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-white text-primary ring-1 ring-blue-200/80 transition-colors group-hover:from-primary group-hover:to-blue-600 group-hover:text-white group-hover:ring-primary">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="truncate text-body font-semibold text-navy group-hover:text-primary">
            {name}
          </h3>
          <div className="flex shrink-0 items-center gap-1">
            {countLabel && (
              <span className="tabular-nums rounded-pill border border-blue-100 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-primary">
                {countLabel}
              </span>
            )}
            {onSelect && (
              <ChevronRight
                className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            )}
          </div>
        </div>
        <p className="text-caption leading-relaxed text-muted">{description}</p>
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
