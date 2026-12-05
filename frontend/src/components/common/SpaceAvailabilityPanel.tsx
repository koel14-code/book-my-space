import {
  AlertCircle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/LoadingState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  BookingRecord,
  MaintenanceWindowBlock,
} from '@/types/booking';
import type { CampusSpace } from '@/types/space';
import {
  buildDailyTimeline,
  checkSpaceAvailability,
  formatCampusTimeRange,
  formatMinutesToTime,
  getBookedSlotsForSpaceOnDate,
  getCampusDateString,
  getCampusNowMinutesOnDate,
  isValidCommittedCampusDate,
  parseTimeToMinutes,
} from '@/utils/bookingAvailability';

export interface SelectableTimeSlot {
  bookingDate: string;
  startTime: string;
  endTime: string;
}

export interface SpaceAvailabilityPanelProps {
  /** Campus space whose daily schedule is displayed. */
  space: CampusSpace;
  /** Currently inspected date in YYYY-MM-DD format. */
  selectedDate: string;
  /** Callback invoked when the user selects a different date. */
  onDateChange: (date: string) => void;
  /** Live booking records read from Supabase schedule RPC. */
  bookings: BookingRecord[];
  /** Scheduled maintenance windows active for this space. */
  maintenanceWindows?: MaintenanceWindowBlock[];
  /** Whether live availability is currently loading. */
  isLoading?: boolean;
  /** Error message when availability could not be fetched. */
  error?: string | null;
  /** Optional callback to retry loading availability after an error. */
  onRetry?: () => void;
  /** Optional callback invoked when the user clicks an available open slot. */
  onSelectSlot?: (slot: SelectableTimeSlot) => void;
  /** Optional minimum selectable date (defaults to today). */
  minDate?: string;
  /** Optional requested start time (HH:mm) for live conflict preview. */
  requestedStartTime?: string;
  /** Optional requested end time (HH:mm) for live conflict preview. */
  requestedEndTime?: string;
  /** Additional wrapper classes. */
  className?: string;
}

function getBookableRangeForOpenSegment(
  dateStr: string,
  startLabel: string,
  endLabel: string,
): { startTime: string; endTime: string; isPast: boolean } {
  const campusToday = getCampusDateString();
  if (dateStr < campusToday) {
    return { startTime: startLabel, endTime: endLabel, isPast: true };
  }

  const segStartMin = parseTimeToMinutes(startLabel) ?? 0;
  const segEndMin = parseTimeToMinutes(endLabel) ?? 0;
  const nowMinutes = getCampusNowMinutesOnDate(dateStr);

  if (nowMinutes === null) {
    return { startTime: startLabel, endTime: endLabel, isPast: false };
  }

  // Advance start to next 15-minute boundary when inspecting today so prefilled times are bookable.
  const roundedNextMin = Math.ceil((nowMinutes + 1) / 15) * 15;
  const effectiveStart = Math.max(segStartMin, roundedNextMin);
  if (effectiveStart >= segEndMin) {
    return { startTime: startLabel, endTime: endLabel, isPast: true };
  }

  return {
    startTime: formatMinutesToTime(effectiveStart),
    endTime: endLabel,
    isPast: false,
  };
}

/**
 * Reusable daily availability overview showing open windows, confirmed bookings,
 * pending approval holds, and scheduled maintenance for a selected space and date.
 */
export function SpaceAvailabilityPanel({
  space,
  selectedDate,
  onDateChange,
  bookings,
  maintenanceWindows = [],
  isLoading = false,
  error = null,
  onRetry,
  onSelectSlot,
  minDate,
  requestedStartTime,
  requestedEndTime,
  className = '',
}: SpaceAvailabilityPanelProps) {
  const dateInputId = useId();
  const isGlobalMaintenance = space.status === 'Under Maintenance';
  const [dateInput, setDateInput] = useState(selectedDate);

  useEffect(() => {
    setDateInput(selectedDate);
  }, [selectedDate]);

  const handlePanelDateChange = (nextDate: string) => {
    setDateInput(nextDate);
    if (isValidCommittedCampusDate(nextDate)) {
      onDateChange(nextDate);
    }
  };

  const handlePanelDateBlur = () => {
    if (!isValidCommittedCampusDate(dateInput)) {
      setDateInput(selectedDate);
    }
  };

  const bookedSlots = useMemo(() => {
    if (!selectedDate) return [];
    return getBookedSlotsForSpaceOnDate(
      space.id,
      selectedDate,
      bookings,
      maintenanceWindows,
    );
  }, [space.id, selectedDate, bookings, maintenanceWindows]);

  const timeline = useMemo(
    () => buildDailyTimeline(bookedSlots),
    [bookedSlots],
  );

  const slotCheck = useMemo(() => {
    if (
      isLoading ||
      Boolean(error) ||
      !selectedDate ||
      !requestedStartTime ||
      !requestedEndTime ||
      requestedStartTime === requestedEndTime
    ) {
      return null;
    }

    return checkSpaceAvailability(
      {
        spaceId: space.id,
        bookingDate: selectedDate,
        startTime: requestedStartTime,
        endTime: requestedEndTime,
      },
      bookings,
      maintenanceWindows,
    );
  }, [
    isLoading,
    error,
    space.id,
    selectedDate,
    requestedStartTime,
    requestedEndTime,
    bookings,
    maintenanceWindows,
  ]);

  return (
    <section
      aria-label={`Daily availability for ${space.name}`}
      className={[
        'space-y-4 rounded-panel border border-border bg-white p-6 shadow-card',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-blue-50 text-primary ring-1 ring-blue-100">
            <Calendar className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-card-title font-semibold text-navy">
              Daily Availability
            </h2>
            <p className="text-caption text-muted">
              IST schedule for {space.code}
            </p>
          </div>
        </div>

        <div className="sm:w-44">
          <label htmlFor={dateInputId} className="sr-only">
            Select availability date
          </label>
          <input
            id={dateInputId}
            type="date"
            min={minDate}
            value={dateInput}
            onChange={(event) => handlePanelDateChange(event.target.value)}
            onBlur={handlePanelDateBlur}
            className="h-10 w-full rounded-control border border-white/12 bg-[#091020] px-3 text-caption font-medium text-slate-100 shadow-control focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
          />
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control border border-border/80 bg-surface px-3.5 py-2.5 text-[11px] font-medium text-slate-700">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-danger" aria-hidden="true" />
          Confirmed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
          Pending Approval
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-purple-600" aria-hidden="true" />
          Maintenance
        </span>
      </div>

      <p className="flex items-start gap-1.5 text-caption text-muted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          Pending approval requests and scheduled maintenance windows lock slots
          in Asia/Kolkata (IST) time.
        </span>
      </p>

      {/* Requested Time Window Live Check */}
      {slotCheck && (
        <div
          role={slotCheck.available ? 'status' : 'alert'}
          className={[
            'flex items-start gap-2.5 rounded-control border px-3.5 py-2.5 text-caption',
            slotCheck.available
              ? 'border-green-200 bg-green-50 text-success'
              : 'border-red-200 bg-red-50 text-danger',
          ].join(' ')}
        >
          {slotCheck.available ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="font-medium">
            {slotCheck.available
              ? `Requested slot (${formatCampusTimeRange(requestedStartTime ?? '', requestedEndTime ?? '')}) is open.`
              : slotCheck.reason}
          </span>
        </div>
      )}

      {/* Daily Timeline */}
      {isLoading ? (
        <LoadingState
          size="sm"
          message="Checking live availability from Supabase..."
        />
      ) : error ? (
        <div
          role="alert"
          className="space-y-3 rounded-control border border-red-200 bg-red-50 px-3.5 py-3 text-caption text-danger"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={onRetry}
            >
              Retry Availability
            </Button>
          )}
        </div>
      ) : selectedDate ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-caption text-muted">
            <span>Schedule for {selectedDate} (IST)</span>
            <span>
              {bookedSlots.length}{' '}
              {bookedSlots.length === 1 ? 'blocked period' : 'blocked periods'}
            </span>
          </div>

          {bookedSlots.length === 0 && (
            <p className="rounded-control border border-green-200 bg-green-50/40 px-3 py-2 text-caption text-success">
              No active bookings or maintenance windows scheduled for this date.
            </p>
          )}

          <ul className="space-y-2" aria-label="Daily time slots">
            {timeline.map((segment, index) => {
              if (segment.kind === 'available') {
                const bookable = getBookableRangeForOpenSegment(
                  selectedDate,
                  segment.startLabel,
                  segment.endLabel,
                );
                const canSelect =
                  Boolean(onSelectSlot) &&
                  !isGlobalMaintenance &&
                  !bookable.isPast;

                if (canSelect && onSelectSlot) {
                  return (
                    <li
                      key={`avail-${segment.startLabel}-${segment.endLabel}-${index}`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onSelectSlot({
                            bookingDate: selectedDate,
                            startTime: bookable.startTime,
                            endTime: bookable.endTime,
                          })
                        }
                        className="flex w-full items-center justify-between gap-2 rounded-control border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-left text-caption transition-colors hover:border-cyan-400/50 hover:bg-cyan-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium text-navy">
                          <Clock
                            className="h-3.5 w-3.5 text-success"
                            aria-hidden="true"
                          />
                          {bookable.startTime} – {bookable.endTime} IST
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-primary">
                          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          Use Slot
                        </span>
                      </button>
                    </li>
                  );
                }

                return (
                  <li
                    key={`avail-${segment.startLabel}-${segment.endLabel}-${index}`}
                    className={[
                      'flex items-center justify-between gap-2 rounded-control border px-3 py-2 text-caption',
                      bookable.isPast || isGlobalMaintenance
                        ? 'border-border bg-surface text-muted'
                        : 'border-green-200 bg-green-50/50 text-navy',
                    ].join(' ')}
                  >
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Clock
                        className={`h-3.5 w-3.5 ${
                          bookable.isPast || isGlobalMaintenance
                            ? 'text-muted'
                            : 'text-success'
                        }`}
                        aria-hidden="true"
                      />
                      {segment.startLabel} – {segment.endLabel} IST
                    </span>
                    <span
                      className={`font-semibold ${
                        bookable.isPast
                          ? 'text-muted'
                          : isGlobalMaintenance
                            ? 'text-orange-700'
                            : 'text-success'
                      }`}
                    >
                      {bookable.isPast
                        ? 'Passed'
                        : isGlobalMaintenance
                          ? 'Unavailable'
                          : 'Available'}
                    </span>
                  </li>
                );
              }

              if (segment.kind === 'maintenance') {
                return (
                  <li
                    key={segment.bookingId ?? `maint-${index}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-purple-200 bg-purple-50/80 px-3 py-2.5 text-caption text-purple-950"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="inline-flex items-center gap-1.5 font-semibold text-navy">
                        <Wrench
                          className="h-3.5 w-3.5 shrink-0 text-purple-700"
                          aria-hidden="true"
                        />
                        {segment.startLabel} – {segment.endLabel} IST
                      </p>
                      <p className="text-[11px] text-purple-900">
                        {segment.maintenanceReason ??
                          segment.purpose ??
                          'Scheduled maintenance'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-pill border border-purple-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-purple-800">
                      Maintenance
                    </span>
                  </li>
                );
              }

              const isPending = segment.status === 'Pending Approval';
              const slotSubtitle = segment.purpose
                ? segment.purpose
                : segment.isOwnBooking === true
                  ? 'Your booking'
                  : segment.isOwnBooking === false
                    ? isPending
                      ? 'Held by another pending request'
                      : 'Reserved by another user'
                    : null;

              return (
                <li
                  key={segment.bookingId ?? `booked-${index}`}
                  className={[
                    'flex flex-wrap items-center justify-between gap-2 rounded-control border px-3 py-2.5 text-caption',
                    isPending
                      ? 'border-amber-200 bg-amber-50/80 text-amber-900'
                      : 'border-red-200 bg-red-50/80 text-danger',
                  ].join(' ')}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="inline-flex items-center gap-1.5 font-semibold text-navy">
                        <Clock
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isPending ? 'text-warning' : 'text-danger'
                          }`}
                          aria-hidden="true"
                        />
                        {segment.startLabel} – {segment.endLabel} IST
                      </p>
                      {segment.isOwnBooking && (
                        <span className="rounded-pill bg-white px-2 py-0.5 text-[10px] font-semibold text-primary ring-1 ring-primary/25">
                          Your Booking
                        </span>
                      )}
                    </div>
                    {slotSubtitle && (
                      <p className="truncate text-[11px] text-slate-600">
                        {slotSubtitle}
                      </p>
                    )}
                  </div>

                  {segment.status &&
                    segment.status !== 'Scheduled Maintenance' && (
                      <StatusBadge status={segment.status} size="sm" />
                    )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="text-caption text-muted">
          Select a date to view confirmed bookings, pending holds, and
          maintenance schedules.
        </p>
      )}
    </section>
  );
}
