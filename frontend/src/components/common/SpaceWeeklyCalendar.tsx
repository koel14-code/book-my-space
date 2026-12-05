import {
  AlertCircle,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { useMemo } from 'react';
import type { SelectableTimeSlot } from '@/components/common/SpaceAvailabilityPanel';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/LoadingState';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  BookingRecord,
  MaintenanceWindowBlock,
} from '@/types/booking';
import type { CampusSpace } from '@/types/space';
import type { CampusWeekRange } from '@/utils/bookingAvailability';
import {
  buildDailyTimeline,
  buildWeeklyHourlyMatrix,
  formatCampusDate,
  formatMinutesToTime,
  getBookedSlotsForSpaceOnDate,
  getCampusDateString,
  getCampusNowMinutesOnDate,
  parseCampusTimestampMs,
  parseTimeToMinutes,
} from '@/utils/bookingAvailability';

export interface SpaceWeeklyCalendarProps {
  space: CampusSpace;
  weekRange: CampusWeekRange;
  selectedDate: string;
  onSelectDate: (dateStr: string) => void;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onCurrentWeek: () => void;
  bookings: BookingRecord[];
  maintenanceWindows: MaintenanceWindowBlock[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectSlot: (slot: SelectableTimeSlot) => void;
  className?: string;
}

function getBookableGapForDay(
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
  const nowMin = getCampusNowMinutesOnDate(dateStr);

  if (nowMin === null) {
    return { startTime: startLabel, endTime: endLabel, isPast: false };
  }

  const nextBookableMin = Math.ceil((nowMin + 1) / 15) * 15;
  const startMin = Math.max(segStartMin, nextBookableMin);
  if (startMin >= segEndMin) {
    return { startTime: startLabel, endTime: endLabel, isPast: true };
  }

  return {
    startTime: formatMinutesToTime(startMin),
    endTime: endLabel,
    isPast: false,
  };
}

/**
 * Interactive Monday–Sunday availability calendar (Asia/Kolkata) backed by
 * `get_space_schedule_range`, displaying Confirmed bookings, Pending Approval
 * requests, Scheduled Maintenance reasons, Today highlighting, and clickable open slots.
 */
export function SpaceWeeklyCalendar({
  space,
  weekRange,
  selectedDate,
  onSelectDate,
  onPreviousWeek,
  onNextWeek,
  onCurrentWeek,
  bookings,
  maintenanceWindows,
  isLoading,
  error,
  onRetry,
  onSelectSlot,
  className = '',
}: SpaceWeeklyCalendarProps) {
  const isCurrentWeekDisplayed = weekRange.days.some((day) => day.isToday);
  const isGlobalMaintenance = space.status === 'Under Maintenance';

  const hourlyMatrix = useMemo(
    () =>
      buildWeeklyHourlyMatrix(
        weekRange.days,
        space.id,
        bookings,
        maintenanceWindows,
        {
          operatingStartHour: 8,
          operatingEndHour: 21,
          spaceStatus: space.status,
        },
      ),
    [weekRange.days, space.id, bookings, maintenanceWindows, space.status],
  );

  const dayBlockedCounts = useMemo(() => {
    const counts = new Map<
      string,
      { bookings: number; maintenance: number }
    >();
    for (const day of weekRange.days) {
      const slots = getBookedSlotsForSpaceOnDate(
        space.id,
        day.dateStr,
        bookings,
        maintenanceWindows,
      );
      let bookingCount = 0;
      let maintCount = 0;
      for (const slot of slots) {
        if (
          slot.blockType === 'Maintenance' ||
          slot.status === 'Scheduled Maintenance'
        ) {
          maintCount += 1;
        } else {
          bookingCount += 1;
        }
      }
      counts.set(day.dateStr, {
        bookings: bookingCount,
        maintenance: maintCount,
      });
    }
    return counts;
  }, [weekRange.days, space.id, bookings, maintenanceWindows]);

  const activeDay =
    weekRange.days.find((day) => day.dateStr === selectedDate) ??
    weekRange.days.find((day) => day.isToday) ??
    weekRange.days[0];

  const selectedDayBlockedSlots = useMemo(() => {
    if (!activeDay) return [];
    return getBookedSlotsForSpaceOnDate(
      space.id,
      activeDay.dateStr,
      bookings,
      maintenanceWindows,
    );
  }, [space.id, activeDay, bookings, maintenanceWindows]);

  const selectedDayTimeline = useMemo(
    () => buildDailyTimeline(selectedDayBlockedSlots),
    [selectedDayBlockedSlots],
  );

  const weekMaintenanceSummaries = useMemo(() => {
    return maintenanceWindows
      .map((windowBlock) => {
        const startMs = parseCampusTimestampMs(windowBlock.startAt);
        const endMs = parseCampusTimestampMs(windowBlock.endAt);
        const startDate = windowBlock.startAt.slice(0, 10);
        const startTime = windowBlock.startAt.slice(11, 16);
        const endDate = windowBlock.endAt.slice(0, 10);
        const endTime = windowBlock.endAt.slice(11, 16);
        const sameDay = startDate === endDate;
        const label = sameDay
          ? `${formatCampusDate(startDate)} · ${startTime} – ${endTime} IST`
          : `${formatCampusDate(startDate)} ${startTime} – ${formatCampusDate(endDate)} ${endTime} IST`;

        return {
          ...windowBlock,
          sortMs: startMs ?? 0,
          valid: startMs !== null && endMs !== null && endMs > startMs,
          label,
        };
      })
      .filter((item) => item.valid)
      .sort((a, b) => a.sortMs - b.sortMs);
  }, [maintenanceWindows]);

  return (
    <section
      aria-label={`Weekly availability calendar for ${space.name}`}
      className={[
        'space-y-5 rounded-panel border border-border bg-white p-5 shadow-card sm:p-6',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Header & Week Navigation */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-cyan-400/25 bg-cyan-400/10 text-cyan-300">
            <Calendar className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-section-title font-semibold text-slate-50">
              Weekly Availability Calendar
            </h2>
            <p className="text-caption text-slate-400">
              Monday – Sunday ({weekRange.rangeLabel}) · Asia/Kolkata (IST)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<ChevronLeft className="h-4 w-4" />}
            onClick={onPreviousWeek}
            aria-label="Previous week"
          >
            Prev Week
          </Button>
          <Button
            variant={isCurrentWeekDisplayed ? 'secondary' : 'outline'}
            size="sm"
            disabled={isCurrentWeekDisplayed}
            onClick={onCurrentWeek}
          >
            This Week
          </Button>
          <Button
            variant="outline"
            size="sm"
            rightIcon={<ChevronRight className="h-4 w-4" />}
            onClick={onNextWeek}
            aria-label="Next week"
          >
            Next Week
          </Button>
        </div>
      </div>

      {/* Distinct Visual Legend */}
      <div className="flex flex-wrap items-center gap-2 rounded-control border border-border/80 bg-surface/90 px-3.5 py-2.5 text-caption font-medium text-slate-700">
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-green-200 bg-green-50/90 px-2.5 py-0.5 text-success">
          <span
            className="h-2 w-2 rounded-full bg-success"
            aria-hidden="true"
          />
          Available (Click to book)
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-red-200 bg-red-50/90 px-2.5 py-0.5 text-danger">
          <span
            className="h-2 w-2 rounded-full bg-danger"
            aria-hidden="true"
          />
          Confirmed
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-amber-200 bg-amber-50/90 px-2.5 py-0.5 text-amber-800">
          <span
            className="h-2 w-2 rounded-full bg-warning"
            aria-hidden="true"
          />
          Pending Approval
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-purple-200 bg-purple-50/90 px-2.5 py-0.5 text-purple-800">
          <span
            className="h-2 w-2 rounded-full bg-purple-600"
            aria-hidden="true"
          />
          Maintenance
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-pill border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-slate-600">
          <span
            className="h-2 w-2 rounded-full bg-slate-400"
            aria-hidden="true"
          />
          Past
        </span>
      </div>

      {isGlobalMaintenance && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-control border border-orange-200 bg-orange-50 px-4 py-3 text-caption text-orange-900"
        >
          <Wrench
            className="mt-0.5 h-4 w-4 shrink-0 text-orange-700"
            aria-hidden="true"
          />
          <span>
            This space is currently marked{' '}
            <strong>Under Maintenance</strong>. New reservations cannot be
            started until an administrator restores availability.
          </span>
        </div>
      )}

      {isLoading ? (
        <LoadingState
          size="md"
          message="Loading weekly schedule from Supabase..."
        />
      ) : error ? (
        <div
          role="alert"
          className="space-y-3 rounded-control border border-red-200 bg-red-50 px-4 py-4 text-caption text-danger"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={onRetry}
          >
            Retry Weekly Schedule
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {bookings.length === 0 && weekMaintenanceSummaries.length === 0 && (
            <p className="flex items-center gap-2 rounded-control border border-green-200 bg-green-50/40 px-3.5 py-2.5 text-caption text-success">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                No bookings or scheduled maintenance blocks for this week — all
                upcoming operating hours are open to select.
              </span>
            </p>
          )}

          {/* Scheduled Maintenance Details for Week */}
          {weekMaintenanceSummaries.length > 0 && (
            <div className="space-y-2 rounded-control border border-purple-200 bg-purple-50/60 p-3.5">
              <p className="flex items-center gap-1.5 text-caption font-semibold text-purple-950">
                <Wrench
                  className="h-3.5 w-3.5 text-purple-700"
                  aria-hidden="true"
                />
                Scheduled Maintenance Windows This Week
              </p>
              <ul className="space-y-1.5 text-caption text-purple-900">
                {weekMaintenanceSummaries.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-t border-purple-200/70 pt-1.5 first:border-t-0 first:pt-0"
                  >
                    <span className="font-medium text-navy">{item.label}</span>
                    <span className="text-[12px] text-purple-900">
                      {item.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Desktop Monday–Sunday Interactive Grid */}
          <div className="hidden overflow-x-auto rounded-control border border-border md:block">
            <table className="w-full min-w-[720px] border-collapse text-left text-caption">
              <thead>
                <tr className="border-b border-border bg-surface">
                  <th
                    scope="col"
                    className="w-24 px-3 py-2.5 font-semibold text-muted"
                  >
                    Time (IST)
                  </th>
                  {weekRange.days.map((day) => {
                    const isSelected = activeDay?.dateStr === day.dateStr;
                    return (
                      <th
                        key={day.dateStr}
                        scope="col"
                        className={[
                          'border-l border-white/[0.07] px-2 py-2 text-center align-top transition-colors',
                          day.isToday
                            ? 'bg-cyan-400/10 text-slate-50 ring-1 ring-inset ring-cyan-400/35'
                            : isSelected
                              ? 'bg-white/[0.05] text-slate-100'
                              : 'text-slate-200',
                        ].join(' ')}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectDate(day.dateStr)}
                          className="flex w-full flex-col items-center gap-0.5 rounded-md px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                        >
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                            {day.weekdayShort}
                          </span>
                          <span className="text-body font-bold text-slate-100">
                            {day.dayOfMonth} {day.monthShort}
                          </span>
                          {day.isToday && (
                            <span className="mt-0.5 rounded-pill bg-cyan-400 px-2 py-0.5 text-[10px] font-bold text-[#04121F]">
                              Today
                            </span>
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {hourlyMatrix.map((row) => {
                  const slotLabel = row[0]?.startTime ?? '';
                  return (
                    <tr key={slotLabel}>
                      <th
                        scope="row"
                        className="bg-surface/60 px-3 py-1.5 font-mono text-[11px] font-semibold text-slate-600"
                      >
                        {slotLabel}
                      </th>
                      {row.map((cell) => {
                        const isTodayCol =
                          weekRange.days.find(
                            (d) => d.dateStr === cell.bookingDate,
                          )?.isToday ?? false;

                        if (cell.kind === 'available' && cell.isSelectable) {
                          return (
                            <td
                              key={`${cell.bookingDate}-${cell.startTime}`}
                              className={[
                                'border-l border-border/70 p-1',
                                isTodayCol ? 'bg-blue-50/25' : '',
                              ].join(' ')}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectSlot({
                                    bookingDate: cell.bookingDate,
                                    startTime: cell.startTime,
                                    endTime: cell.endTime,
                                  })
                                }
                                title={`Book ${cell.bookingDate} ${cell.startTime}–${cell.endTime} IST`}
                                aria-label={`Select available slot ${cell.bookingDate} ${cell.startTime} to ${cell.endTime} IST`}
                                className="flex h-8 w-full items-center justify-center rounded-md border border-emerald-400/30 bg-emerald-400/10 text-[11px] font-semibold text-emerald-300 transition-all hover:border-cyan-400/50 hover:bg-cyan-400/15 hover:text-cyan-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40"
                              >
                                Open
                              </button>
                            </td>
                          );
                        }

                        if (cell.kind === 'confirmed') {
                          return (
                            <td
                              key={`${cell.bookingDate}-${cell.startTime}`}
                              className="border-l border-border/70 p-1"
                            >
                              <div
                                title={
                                  cell.isOwnBooking
                                    ? 'Your confirmed booking'
                                    : 'Confirmed reservation'
                                }
                                className="flex h-8 w-full items-center justify-center rounded-md border border-red-200 bg-red-50 px-1 text-[11px] font-semibold text-danger"
                              >
                                {cell.isOwnBooking ? 'Yours' : 'Booked'}
                              </div>
                            </td>
                          );
                        }

                        if (cell.kind === 'pending') {
                          return (
                            <td
                              key={`${cell.bookingDate}-${cell.startTime}`}
                              className="border-l border-border/70 p-1"
                            >
                              <div
                                title={
                                  cell.isOwnBooking
                                    ? 'Your pending approval request'
                                    : 'Pending approval hold'
                                }
                                className="flex h-8 w-full items-center justify-center rounded-md border border-amber-200 bg-amber-50 px-1 text-[11px] font-semibold text-amber-800"
                              >
                                {cell.isOwnBooking ? 'Yours*' : 'Pending'}
                              </div>
                            </td>
                          );
                        }

                        if (
                          cell.kind === 'maintenance' ||
                          cell.kind === 'space_maintenance'
                        ) {
                          return (
                            <td
                              key={`${cell.bookingDate}-${cell.startTime}`}
                              className="border-l border-border/70 p-1"
                            >
                              <div
                                title={
                                  cell.maintenanceReason ??
                                  'Scheduled maintenance'
                                }
                                className="flex h-8 w-full items-center justify-center gap-1 rounded-md border border-purple-200 bg-purple-50 px-1 text-[11px] font-semibold text-purple-800"
                              >
                                <Wrench
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Maint.</span>
                              </div>
                            </td>
                          );
                        }

                        return (
                          <td
                            key={`${cell.bookingDate}-${cell.startTime}`}
                            className="border-l border-border/70 p-1"
                          >
                            <div className="flex h-8 w-full items-center justify-center rounded-md bg-slate-50 text-[11px] text-slate-400">
                              —
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Day Selector Strip (Mobile Primary + Desktop Selected-Day Switcher) */}
          <div className="space-y-3 rounded-control border border-border/80 bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-caption font-semibold text-navy">
                Day Breakdown &amp; Custom Open Windows
              </p>
              {activeDay && (
                <span className="text-caption text-muted">
                  {activeDay.weekdayLong}, {activeDay.fullLabel}
                  {activeDay.isToday ? ' (Today)' : ''}
                </span>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Days of selected week"
              className="grid grid-cols-7 gap-1.5"
            >
              {weekRange.days.map((day) => {
                const isSelected = activeDay?.dateStr === day.dateStr;
                const summary = dayBlockedCounts.get(day.dateStr);
                const hasBlocks =
                  (summary?.bookings ?? 0) + (summary?.maintenance ?? 0) > 0;

                return (
                  <button
                    key={day.dateStr}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectDate(day.dateStr)}
                    className={[
                      'flex flex-col items-center gap-0.5 rounded-control border px-1.5 py-2 text-center transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40',
                      isSelected
                        ? 'border-cyan-400 bg-cyan-400 text-[#04121F] shadow-control'
                        : day.isToday
                          ? 'border-cyan-400/45 bg-cyan-400/10 text-slate-100 hover:bg-cyan-400/15'
                          : 'border-white/[0.08] bg-[#091020] text-slate-200 hover:border-cyan-400/35',
                    ].join(' ')}
                  >
                    <span
                      className={`text-[10px] font-semibold uppercase ${
                        isSelected ? 'text-[#04121F]/80' : 'text-slate-400'
                      }`}
                    >
                      {day.weekdayShort}
                    </span>
                    <span className="text-caption font-bold">
                      {day.dayOfMonth}
                    </span>
                    {hasBlocks ? (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected
                            ? 'bg-[#04121F]'
                            : (summary?.maintenance ?? 0) > 0
                              ? 'bg-violet-400'
                              : 'bg-amber-400'
                        }`}
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="h-1.5 w-1.5" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Focused Day Exact Timeline with Clickable Open Intervals */}
            {activeDay && (
              <ul
                aria-label={`Time slots for ${activeDay.fullLabel}`}
                className="space-y-2 pt-1"
              >
                {selectedDayTimeline.map((segment, index) => {
                  if (segment.kind === 'available') {
                    const bookable = getBookableGapForDay(
                      activeDay.dateStr,
                      segment.startLabel,
                      segment.endLabel,
                    );
                    const isClickable =
                      !isGlobalMaintenance && !bookable.isPast;

                    if (isClickable) {
                      return (
                        <li
                          key={`day-avail-${segment.startLabel}-${segment.endLabel}-${index}`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onSelectSlot({
                                bookingDate: activeDay.dateStr,
                                startTime: bookable.startTime,
                                endTime: bookable.endTime,
                              })
                            }
                            className="flex w-full items-center justify-between gap-2 rounded-control border border-green-200 bg-white px-3.5 py-2.5 text-left text-caption transition-colors hover:border-primary hover:bg-blue-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          >
                            <span className="inline-flex items-center gap-2 font-semibold text-navy">
                              <Clock
                                className="h-3.5 w-3.5 text-success"
                                aria-hidden="true"
                              />
                              {bookable.startTime} – {bookable.endTime} IST
                            </span>
                            <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                              <CalendarPlus
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Book Slot
                            </span>
                          </button>
                        </li>
                      );
                    }

                    return (
                      <li
                        key={`day-avail-${segment.startLabel}-${segment.endLabel}-${index}`}
                        className="flex items-center justify-between gap-2 rounded-control border border-border bg-white/70 px-3.5 py-2 text-caption text-muted"
                      >
                        <span className="inline-flex items-center gap-2 font-medium">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {segment.startLabel} – {segment.endLabel} IST
                        </span>
                        <span className="font-semibold">
                          {isGlobalMaintenance ? 'Unavailable' : 'Passed'}
                        </span>
                      </li>
                    );
                  }

                  if (segment.kind === 'maintenance') {
                    return (
                      <li
                        key={segment.bookingId ?? `day-maint-${index}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-purple-200 bg-purple-50 px-3.5 py-2.5 text-caption text-purple-950"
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
                              'Scheduled maintenance window'}
                          </p>
                        </div>
                        <span className="inline-flex items-center rounded-pill border border-purple-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-purple-800">
                          Maintenance
                        </span>
                      </li>
                    );
                  }

                  const isPending = segment.status === 'Pending Approval';
                  return (
                    <li
                      key={segment.bookingId ?? `day-booked-${index}`}
                      className={[
                        'flex flex-wrap items-center justify-between gap-2 rounded-control border px-3.5 py-2.5 text-caption',
                        isPending
                          ? 'border-amber-200 bg-amber-50/90 text-amber-900'
                          : 'border-red-200 bg-red-50/90 text-danger',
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
                        <p className="text-[11px] text-slate-600">
                          {segment.isOwnBooking
                            ? 'Reserved under your account'
                            : isPending
                              ? 'Held by a pending request'
                              : 'Occupied slot'}
                        </p>
                      </div>
                      {segment.status &&
                        segment.status !== 'Scheduled Maintenance' && (
                          <StatusBadge status={segment.status} size="sm" />
                        )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
