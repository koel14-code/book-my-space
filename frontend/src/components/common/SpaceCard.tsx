import { ArrowRight, Building2, Layers, Sparkles, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { CampusSpace, SpaceStatus } from '@/types/space';

export interface SpaceCardProps {
  /** Campus space record to render. */
  space: CampusSpace;
  /** Optional handler invoked when the user clicks "View Details". */
  onViewDetails?: (space: CampusSpace) => void;
  /** Optional secondary action label (e.g. "Book Slot") when a live slot window is selected. */
  secondaryActionLabel?: string;
  /** Optional handler invoked when the user clicks the secondary action button. */
  onSecondaryAction?: (space: CampusSpace) => void;
  /** Optional badge text summarizing live availability for a chosen window. */
  slotStatusLabel?: string;
  /** Optional explanation when an alternative space differs from requested requirements. */
  fitNote?: string | null;
  /** Presentation layout mode for discovery views. */
  layout?: 'grid' | 'list';
  /** Maximum facility badges displayed before collapsing into "+N more". */
  maxVisibleFacilities?: number;
  /** Additional container classes. */
  className?: string;
}

const statusAccentBar: Record<SpaceStatus, string> = {
  Available: 'bg-emerald-400/80',
  Approved: 'bg-emerald-400/80',
  Pending: 'bg-amber-400/80',
  'Under Maintenance': 'bg-violet-400/80',
  Occupied: 'bg-rose-400/80',
  Rejected: 'bg-rose-400/80',
};

/**
 * Quiet-futuristic graphite card displaying campus space metadata, facilities,
 * and mint-green/amber/rose availability status.
 */
export function SpaceCard({
  space,
  onViewDetails,
  secondaryActionLabel,
  onSecondaryAction,
  slotStatusLabel,
  fitNote,
  layout = 'grid',
  maxVisibleFacilities = 3,
  className = '',
}: SpaceCardProps) {
  const visibleFacilities = space.facilities.slice(0, maxVisibleFacilities);
  const remainingFacilities = space.facilities.length - visibleFacilities.length;
  const isList = layout === 'list';

  return (
    <article
      className={[
        'group relative flex overflow-hidden rounded-card border border-white/[0.08] bg-[#0D1526] shadow-card transition-all ease-ui',
        'hover:-translate-y-0.5 hover:border-cyan-400/35 hover:bg-[#111C31] hover:shadow-card-hover',
        isList
          ? 'flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between'
          : 'h-full flex-col justify-between',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 z-10 h-px ${statusAccentBar[space.status]}`}
      />

      <div className={isList ? 'flex-1 space-y-3' : 'flex flex-col'}>
        <div
          className={
            isList
              ? 'flex items-start justify-between gap-3'
              : 'border-b border-white/[0.06] bg-[#10192D]/70 px-5 pt-5 pb-4'
          }
        >
          <div className="flex w-full items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center rounded-pill border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                  {space.category}
                </span>
                <span className="rounded border border-white/10 bg-[#080F20] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-300">
                  {space.code}
                </span>
              </div>
              <h3 className="truncate font-display text-card-title font-bold text-slate-50 transition-colors group-hover:text-cyan-300">
                {space.name}
              </h3>
            </div>
            {!isList && <StatusBadge status={space.status} size="sm" />}
          </div>
        </div>

        <div className={isList ? 'space-y-3' : 'space-y-3.5 px-5 pt-4'}>
          <dl
            className={[
              'rounded-control border border-white/[0.06] bg-[#091020] p-3 text-caption',
              isList
                ? 'flex flex-wrap items-center gap-x-5 gap-y-2'
                : 'grid grid-cols-2 gap-2.5',
            ].join(' ')}
          >
            <div className="flex items-center gap-1.5 text-slate-300">
              <Building2
                className="h-3.5 w-3.5 shrink-0 text-cyan-400"
                aria-hidden="true"
              />
              <dt className="sr-only">Building</dt>
              <dd className="truncate font-medium">{space.building}</dd>
            </div>

            <div className="flex items-center gap-1.5 text-slate-300">
              <Layers
                className="h-3.5 w-3.5 shrink-0 text-violet-400"
                aria-hidden="true"
              />
              <dt className="sr-only">Floor</dt>
              <dd className="truncate">{space.floor}</dd>
            </div>

            <div
              className={[
                'flex items-center gap-1.5 text-slate-300',
                isList ? '' : 'col-span-2',
              ].join(' ')}
            >
              <Users
                className="h-3.5 w-3.5 shrink-0 text-cyan-400"
                aria-hidden="true"
              />
              <dt className="sr-only">Capacity</dt>
              <dd>
                Capacity:{' '}
                <span className="tabular-nums font-semibold text-slate-100">
                  {space.capacity}
                </span>{' '}
                seats
              </dd>
            </div>
          </dl>

          {space.facilities.length > 0 && (
            <div className="space-y-1.5">
              {!isList && (
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Facilities
                </p>
              )}
              <ul className="flex flex-wrap gap-1.5" aria-label="Space facilities">
                {visibleFacilities.map((facility) => (
                  <li
                    key={facility}
                    className="rounded-md border border-white/[0.08] bg-[#131D33] px-2 py-0.5 text-[11px] font-medium text-slate-300"
                  >
                    {facility}
                  </li>
                ))}
                {remainingFacilities > 0 && (
                  <li className="rounded-md border border-violet-400/25 bg-violet-500/12 px-2 py-0.5 text-[11px] font-semibold text-violet-300">
                    +{remainingFacilities} more
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div
        className={
          isList
            ? 'flex shrink-0 flex-row flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.07] pt-3 md:flex-col md:items-end md:justify-center md:border-t-0 md:border-l md:pt-0 md:pl-5'
            : 'mt-4 space-y-2.5 border-t border-white/[0.06] bg-[#0A1120]/60 px-5 py-4'
        }
      >
        {isList && <StatusBadge status={space.status} size="sm" />}
        {slotStatusLabel && (
          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{slotStatusLabel}</span>
          </p>
        )}
        {fitNote && (
          <p className="rounded-md border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-200">
            Partial match: {fitNote}
          </p>
        )}
        <div
          className={
            isList
              ? 'flex flex-wrap items-center gap-2'
              : 'flex items-center gap-2'
          }
        >
          <Button
            variant="outline"
            size="sm"
            fullWidth={!isList && !onSecondaryAction}
            className={!isList && onSecondaryAction ? 'flex-1' : undefined}
            rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
            onClick={() => onViewDetails?.(space)}
            aria-label={`View details for ${space.name}`}
          >
            View Details
          </Button>
          {secondaryActionLabel && onSecondaryAction && (
            <Button
              variant="primary"
              size="sm"
              className={!isList ? 'flex-1' : undefined}
              onClick={() => onSecondaryAction(space)}
              aria-label={`${secondaryActionLabel} for ${space.name}`}
            >
              {secondaryActionLabel}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
