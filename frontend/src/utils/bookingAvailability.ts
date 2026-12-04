import type {
  BookingRecord,
  BookingStatus,
  MaintenanceWindowBlock,
} from '@/types/booking';
import type { CampusSpace, SpaceStatus } from '@/types/space';

export type ScheduleDisplayStatus = BookingStatus | 'Scheduled Maintenance';

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;

export const CAMPUS_TIME_ZONE = 'Asia/Kolkata' as const;
export const IST_OFFSET_MS = 330 * MS_PER_MINUTE;

const CAMPUS_DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: CAMPUS_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const CAMPUS_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: CAMPUS_TIME_ZONE,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

/**
 * Statuses that actively occupy a time slot and block overlapping requests.
 * Cancelled and Rejected bookings are intentionally excluded.
 */
export const BLOCKING_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  'Confirmed',
  'Pending Approval',
]);

export interface TimeIntervalMs {
  startMs: number;
  endMs: number;
  spansMidnight: boolean;
}

export interface AvailabilityCheckInput {
  spaceId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  excludeBookingId?: string;
}

export interface AvailabilityCheckResult {
  available: boolean;
  conflictingBookings: BookingRecord[];
  conflictingMaintenance?: MaintenanceWindowBlock[];
  reason?: string;
}

export interface DailyBookedSlot {
  bookingId: string;
  blockType?: 'Booking' | 'Maintenance';
  startTime: string;
  endTime: string;
  displayRange: string;
  status: ScheduleDisplayStatus;
  purpose: string;
  maintenanceReason?: string;
  startMinutesFromMidnight: number;
  endMinutesFromMidnight: number;
  isOwnBooking?: boolean;
}

export interface DailyTimelineSegment {
  kind: 'available' | 'booked' | 'maintenance';
  startLabel: string;
  endLabel: string;
  status?: ScheduleDisplayStatus;
  purpose?: string;
  bookingId?: string;
  isOwnBooking?: boolean;
  maintenanceReason?: string;
}

export interface CampusWeekDay {
  dateStr: string;
  weekdayShort: string;
  weekdayLong: string;
  dayOfMonth: string;
  monthShort: string;
  fullLabel: string;
  isToday: boolean;
  isPastDay: boolean;
}

export interface CampusWeekRange {
  weekStartDate: string;
  weekEndDate: string;
  rangeLabel: string;
  days: CampusWeekDay[];
}

export type WeeklyCellKind =
  | 'available'
  | 'confirmed'
  | 'pending'
  | 'maintenance'
  | 'space_maintenance'
  | 'past';

export interface WeeklyHourSlotCell {
  bookingDate: string;
  startTime: string;
  endTime: string;
  kind: WeeklyCellKind;
  isSelectable: boolean;
  isOwnBooking: boolean;
  maintenanceReason?: string;
}

function createUtcMidnightDate(
  year: number,
  month: number,
  day: number,
): Date {
  const probe = new Date(0);
  probe.setUTCFullYear(year, month - 1, day);
  probe.setUTCHours(0, 0, 0, 0);
  return probe;
}

/**
 * Parses and validates a YYYY-MM-DD calendar date into numeric parts,
 * handling JavaScript years 0..99 accurately without 1900-offset coercion.
 */
export function parseCampusDateParts(
  dateStr: string,
): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const probe = createUtcMidnightDate(year, month, day);
  if (
    Number.isNaN(probe.getTime()) ||
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Returns true only when dateStr is a valid calendar YYYY-MM-DD date in the
 * modern bookable year range (1900–2100), filtering out intermediate typing values
 * like "0002-12-05", "0020-12-05", or "0202-12-05".
 */
export function isValidCommittedCampusDate(dateStr: string): boolean {
  const parts = parseCampusDateParts(dateStr);
  return Boolean(parts && parts.year >= 1900 && parts.year <= 2100);
}

/**
 * Checks whether a YYYY-MM-DD date equals today's date in Asia/Kolkata (IST).
 */
export function isCampusToday(
  dateStr: string,
  now: Date = new Date(),
): boolean {
  return dateStr.trim() === getCampusDateString(now);
}

/**
 * Adds signed integer days to a YYYY-MM-DD calendar date without local timezone shifts.
 */
export function addCampusDays(dateStr: string, deltaDays: number): string {
  const parts = parseCampusDateParts(dateStr);
  if (!parts) return dateStr;

  const shifted = createUtcMidnightDate(parts.year, parts.month, parts.day + deltaDays);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const WEEKDAY_SHORT_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: CAMPUS_TIME_ZONE,
  weekday: 'short',
});

const WEEKDAY_LONG_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: CAMPUS_TIME_ZONE,
  weekday: 'long',
});

const MONTH_SHORT_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: CAMPUS_TIME_ZONE,
  month: 'short',
});

/**
 * Builds a Monday–Sunday week descriptor anchored to Asia/Kolkata for any YYYY-MM-DD date.
 */
export function getCampusWeekDates(
  anchorDateStr: string,
  now: Date = new Date(),
): CampusWeekRange {
  const campusToday = getCampusDateString(now);
  const parsed = parseCampusDateParts(anchorDateStr)
    ? anchorDateStr.trim()
    : campusToday;
  const parts = parseCampusDateParts(parsed)!;
  const utcDay = createUtcMidnightDate(
    parts.year,
    parts.month,
    parts.day,
  ).getUTCDay();
  const mondayOffset = utcDay === 0 ? -6 : 1 - utcDay;
  const weekStartDate = addCampusDays(parsed, mondayOffset);
  const weekEndDate = addCampusDays(weekStartDate, 6);

  const days: CampusWeekDay[] = Array.from({ length: 7 }, (_, index) => {
    const dateStr = addCampusDays(weekStartDate, index);
    const noonInstant = new Date(
      getCampusDayStartMs(dateStr)! + 12 * MS_PER_HOUR,
    );
    const dayParts = parseCampusDateParts(dateStr)!;

    return {
      dateStr,
      weekdayShort: WEEKDAY_SHORT_FORMATTER.format(noonInstant),
      weekdayLong: WEEKDAY_LONG_FORMATTER.format(noonInstant),
      dayOfMonth: String(dayParts.day).padStart(2, '0'),
      monthShort: MONTH_SHORT_FORMATTER.format(noonInstant),
      fullLabel: CAMPUS_DATE_FORMATTER.format(noonInstant),
      isToday: dateStr === campusToday,
      isPastDay: dateStr < campusToday,
    };
  });

  const startDay = days[0];
  const endDay = days[6];
  const rangeLabel = `${startDay.dayOfMonth} ${startDay.monthShort} – ${endDay.fullLabel}`;

  return {
    weekStartDate,
    weekEndDate,
    rangeLabel,
    days,
  };
}

/**
 * Parses a naive campus IST wall-clock timestamp (YYYY-MM-DDTHH:mm[:ss]) into UTC epoch ms.
 */
export function parseCampusTimestampMs(rawTimestamp: string): number | null {
  const match =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(
      rawTimestamp.trim(),
    );
  if (!match) return null;

  const dayStartMs = getCampusDayStartMs(match[1]);
  if (dayStartMs === null) return null;

  const hour = Number(match[2]);
  const minute = Number(match[3]);
  const second = Number(match[4] ?? '0');
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    !Number.isInteger(second) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  return (
    dayStartMs +
    hour * MS_PER_HOUR +
    minute * MS_PER_MINUTE +
    second * 1_000
  );
}

/**
 * Formats an YYYY-MM-DD + HH:mm pair into current IST minutes past midnight if it matches today.
 */
export function getCampusNowMinutesOnDate(
  dateStr: string,
  now: Date = new Date(),
): number | null {
  if (!isCampusToday(dateStr, now)) return null;
  const dayStartMs = getCampusDayStartMs(dateStr);
  if (dayStartMs === null) return null;
  const diffMin = Math.floor((now.getTime() - dayStartMs) / MS_PER_MINUTE);
  return Math.max(0, Math.min(24 * 60, diffMin));
}

/**
 * Formats an instant into YYYY-MM-DD in campus local time (Asia/Kolkata, UTC+05:30).
 */
export function getCampusDateString(now: Date = new Date()): string {
  const istShifted = new Date(now.getTime() + IST_OFFSET_MS);
  const year = istShifted.getUTCFullYear();
  const month = String(istShifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istShifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface SlotDurationOption {
  minutes: number;
  label: string;
}

export const SLOT_DURATION_PRESETS: readonly SlotDurationOption[] = [
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hour' },
  { minutes: 90, label: '1.5 hours' },
  { minutes: 120, label: '2 hours' },
  { minutes: 180, label: '3 hours' },
];

/**
 * Returns true when startTime and endTime form an overnight interval crossing midnight (end < start).
 */
export function isOvernightTimeRange(
  startTime: string,
  endTime: string,
): boolean {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  return startMin !== null && endMin !== null && endMin < startMin;
}

/**
 * Adds a duration in minutes to a HH:mm start time, rolling across midnight when needed.
 * Returns null only when duration is invalid or >= 24 hours.
 */
export function computeEndTimeForDuration(
  startTime: string,
  durationMinutes: number,
): string | null {
  const startMin = parseTimeToMinutes(startTime);
  if (
    startMin === null ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes <= 0 ||
    durationMinutes >= 24 * 60
  ) {
    return null;
  }

  const endMin = (startMin + Math.round(durationMinutes)) % (24 * 60);
  if (endMin === startMin) {
    return null;
  }

  return formatMinutesToTime(endMin);
}

/**
 * Returns duration in minutes for a valid HH:mm range (rolling across midnight when end < start).
 */
export function getDurationMinutesForRange(
  startTime: string,
  endTime: string,
): number | null {
  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  if (startMin === null || endMin === null || startMin === endMin) {
    return null;
  }
  return endMin > startMin ? endMin - startMin : 24 * 60 - startMin + endMin;
}

/**
 * Checks whether a date + start/end window has already passed in Asia/Kolkata (IST),
 * matching the PostgreSQL availability RPC cutoff rule.
 */
export function isSlotWindowInPast(
  bookingDate: string,
  startTime: string,
  endTime: string,
  now: Date = new Date(),
): boolean {
  const interval = getTimeIntervalMs(bookingDate, startTime, endTime);
  if (!interval) return false;
  const nowMs = now.getTime();
  return interval.startMs <= nowMs || interval.endMs <= nowMs;
}

/**
 * Returns the UTC epoch millisecond corresponding to 00:00:00 in Asia/Kolkata for YYYY-MM-DD.
 */
export function getCampusDayStartMs(dateStr: string): number | null {
  const parts = parseCampusDateParts(dateStr);
  if (!parts) return null;
  return (
    createUtcMidnightDate(parts.year, parts.month, parts.day).getTime() -
    IST_OFFSET_MS
  );
}

/**
 * Parses a YYYY-MM-DD string into a Date representing midnight in Asia/Kolkata.
 */
export function parseLocalDate(dateStr: string): Date | null {
  const dayStartMs = getCampusDayStartMs(dateStr);
  return dayStartMs === null ? null : new Date(dayStartMs);
}

/**
 * Parses an HH:mm string into minutes since midnight.
 */
export function parseTimeToMinutes(timeStr: string): number | null {
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2) return null;
  const [hour, minute] = parts;
  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return hour * 60 + minute;
}

/**
 * Formats minutes (0..1440) to HH:mm.
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Formats a YYYY-MM-DD campus calendar date cleanly in Asia/Kolkata (IST).
 */
export function formatCampusDate(dateStr: string): string {
  const dayStartMs = getCampusDayStartMs(dateStr);
  if (dayStartMs === null) {
    return dateStr;
  }

  // Evaluate at 12:00 IST so the formatted calendar date is unambiguous.
  return CAMPUS_DATE_FORMATTER.format(new Date(dayStartMs + 12 * MS_PER_HOUR));
}

/**
 * Formats a booking start/end window consistently with explicit IST label.
 */
export function formatCampusTimeRange(
  startTime: string,
  endTime: string,
): string {
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);
  if (startMinutes === null || endMinutes === null) {
    return `${startTime} – ${endTime} IST`;
  }

  const startLabel = formatMinutesToTime(startMinutes);
  const endLabel = formatMinutesToTime(endMinutes);
  const nextDaySuffix = endMinutes <= startMinutes ? ' (+1 day)' : '';
  return `${startLabel} – ${endLabel} IST${nextDaySuffix}`;
}

/**
 * Formats an ISO timestamp string in campus local time (Asia/Kolkata, IST).
 */
export function formatCampusDateTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }

  const formatted = CAMPUS_DATETIME_FORMATTER.format(parsed).replace(
    /\b(am|pm)\b/i,
    (match) => match.toUpperCase(),
  );
  return `${formatted} IST`;
}

/**
 * Converts a booking's date and start/end times into absolute millisecond bounds in
 * Asia/Kolkata (IST), automatically rolling end time across midnight when endTime <= startTime.
 */
export function getTimeIntervalMs(
  bookingDate: string,
  startTime: string,
  endTime: string,
): TimeIntervalMs | null {
  const dayStartMs = getCampusDayStartMs(bookingDate);
  const startMinutes = parseTimeToMinutes(startTime);
  const endMinutes = parseTimeToMinutes(endTime);

  if (
    dayStartMs === null ||
    startMinutes === null ||
    endMinutes === null ||
    startMinutes === endMinutes
  ) {
    return null;
  }

  const startMs = dayStartMs + startMinutes * MS_PER_MINUTE;
  const spansMidnight = endMinutes < startMinutes;
  const endMs =
    dayStartMs +
    endMinutes * MS_PER_MINUTE +
    (spansMidnight ? MS_PER_DAY : 0);

  return { startMs, endMs, spansMidnight };
}

/**
 * Returns true when a booking is Confirmed or Pending Approval and its scheduled IST end time
 * has not yet passed.
 */
export function isBookingUpcoming(
  booking: BookingRecord,
  now: Date = new Date(),
): boolean {
  if (!isBookingBlockingStatus(booking.status)) {
    return false;
  }

  const interval = getTimeIntervalMs(
    booking.bookingDate,
    booking.startTime,
    booking.endTime,
  );
  return Boolean(interval && interval.endMs > now.getTime());
}

/**
 * Standard half-open interval overlap check: [aStart, aEnd) overlaps [bStart, bEnd).
 * Touching endpoints (e.g. 10:00-11:00 and 11:00-12:00) return false.
 */
export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Returns true when a booking's status actively holds a space's time slot.
 */
export function isBookingBlockingStatus(status: BookingStatus): boolean {
  return BLOCKING_BOOKING_STATUSES.has(status);
}

/**
 * Checks whether a space is available for a requested date and time window
 * against a list of persisted bookings and optional scheduled maintenance windows.
 */
export function checkSpaceAvailability(
  input: AvailabilityCheckInput,
  bookings: BookingRecord[],
  maintenanceWindows: MaintenanceWindowBlock[] = [],
): AvailabilityCheckResult {
  const requested = getTimeIntervalMs(
    input.bookingDate,
    input.startTime,
    input.endTime,
  );

  if (!requested) {
    return {
      available: false,
      conflictingBookings: [],
      conflictingMaintenance: [],
      reason: 'Invalid booking date or time range.',
    };
  }

  const conflictingMaintenance = maintenanceWindows.filter((windowBlock) => {
    if (windowBlock.spaceId !== input.spaceId) return false;
    const startMs = parseCampusTimestampMs(windowBlock.startAt);
    const endMs = parseCampusTimestampMs(windowBlock.endAt);
    if (startMs === null || endMs === null || endMs <= startMs) return false;

    return intervalsOverlap(startMs, endMs, requested.startMs, requested.endMs);
  });

  if (conflictingMaintenance.length > 0) {
    const primaryMaintenance = conflictingMaintenance[0];
    return {
      available: false,
      conflictingBookings: [],
      conflictingMaintenance,
      reason: `Overlaps scheduled maintenance: ${primaryMaintenance.reason}.`,
    };
  }

  const conflictingBookings = bookings.filter((booking) => {
    if (booking.spaceId !== input.spaceId) return false;
    if (input.excludeBookingId && booking.id === input.excludeBookingId) {
      return false;
    }
    if (!isBookingBlockingStatus(booking.status)) return false;

    const existing = getTimeIntervalMs(
      booking.bookingDate,
      booking.startTime,
      booking.endTime,
    );
    if (!existing) return false;

    return intervalsOverlap(
      existing.startMs,
      existing.endMs,
      requested.startMs,
      requested.endMs,
    );
  });

  if (conflictingBookings.length === 0) {
    return {
      available: true,
      conflictingBookings: [],
      conflictingMaintenance: [],
    };
  }

  const primary = conflictingBookings[0];
  const statusLabel =
    primary.status === 'Pending Approval' ? 'pending approval' : 'confirmed';

  return {
    available: false,
    conflictingBookings,
    conflictingMaintenance: [],
    reason: `Conflicts with an existing ${statusLabel} booking (${primary.startTime} – ${primary.endTime}).`,
  };
}

/**
 * Returns all occupied/held time slots and maintenance blocks for a space on a
 * specific calendar date, including overnight bookings and multi-day maintenance.
 */
export function getBookedSlotsForSpaceOnDate(
  spaceId: string,
  dateStr: string,
  bookings: BookingRecord[],
  maintenanceWindows: MaintenanceWindowBlock[] = [],
): DailyBookedSlot[] {
  const dayStartMs = getCampusDayStartMs(dateStr);
  if (dayStartMs === null) return [];

  const dayEndMs = dayStartMs + MS_PER_DAY;

  const slots: DailyBookedSlot[] = [];

  for (const booking of bookings) {
    if (booking.spaceId !== spaceId) continue;
    if (!isBookingBlockingStatus(booking.status)) continue;

    const interval = getTimeIntervalMs(
      booking.bookingDate,
      booking.startTime,
      booking.endTime,
    );
    if (!interval) continue;

    if (!intervalsOverlap(interval.startMs, interval.endMs, dayStartMs, dayEndMs)) {
      continue;
    }

    const clampedStartMs = Math.max(interval.startMs, dayStartMs);
    const clampedEndMs = Math.min(interval.endMs, dayEndMs);

    const startMinutes = Math.round((clampedStartMs - dayStartMs) / MS_PER_MINUTE);
    const endMinutes = Math.round((clampedEndMs - dayStartMs) / MS_PER_MINUTE);

    const startsEarlierDay = interval.startMs < dayStartMs;
    const endsNextDay = interval.endMs > dayEndMs;

    const displayRange = `${startsEarlierDay ? '00:00 (cont.)' : booking.startTime} – ${
      endsNextDay ? '24:00 (next day)' : booking.endTime
    }`;

    slots.push({
      bookingId: booking.id,
      blockType: 'Booking',
      startTime: formatMinutesToTime(startMinutes),
      endTime: formatMinutesToTime(endMinutes),
      displayRange,
      status: booking.status,
      purpose: booking.purpose,
      startMinutesFromMidnight: startMinutes,
      endMinutesFromMidnight: endMinutes,
      ...(booking.isOwnBooking !== undefined
        ? { isOwnBooking: booking.isOwnBooking }
        : {}),
    });
  }

  for (const windowBlock of maintenanceWindows) {
    if (windowBlock.spaceId !== spaceId) continue;
    const startMs = parseCampusTimestampMs(windowBlock.startAt);
    const endMs = parseCampusTimestampMs(windowBlock.endAt);
    if (startMs === null || endMs === null || endMs <= startMs) continue;

    if (!intervalsOverlap(startMs, endMs, dayStartMs, dayEndMs)) {
      continue;
    }

    const clampedStartMs = Math.max(startMs, dayStartMs);
    const clampedEndMs = Math.min(endMs, dayEndMs);

    const startMinutes = Math.round((clampedStartMs - dayStartMs) / MS_PER_MINUTE);
    const endMinutes = Math.round((clampedEndMs - dayStartMs) / MS_PER_MINUTE);
    const startTime = formatMinutesToTime(startMinutes);
    const endTime = formatMinutesToTime(endMinutes);

    const startsEarlierDay = startMs < dayStartMs;
    const endsNextDay = endMs > dayEndMs;

    const displayRange = `${startsEarlierDay ? '00:00 (cont.)' : startTime} – ${
      endsNextDay ? '24:00 (next day)' : endTime
    }`;

    slots.push({
      bookingId: windowBlock.id,
      blockType: 'Maintenance',
      startTime,
      endTime,
      displayRange,
      status: 'Scheduled Maintenance',
      purpose: windowBlock.reason,
      maintenanceReason: windowBlock.reason,
      startMinutesFromMidnight: startMinutes,
      endMinutesFromMidnight: endMinutes,
    });
  }

  return slots.sort((a, b) => {
    if (a.startMinutesFromMidnight !== b.startMinutesFromMidnight) {
      return a.startMinutesFromMidnight - b.startMinutesFromMidnight;
    }
    return a.endMinutesFromMidnight - b.endMinutesFromMidnight;
  });
}

/**
 * Builds a chronological daily timeline combining available windows, booked slots,
 * and scheduled maintenance blocks across campus operating hours (default 08:00–21:00).
 */
export function buildDailyTimeline(
  bookedSlots: DailyBookedSlot[],
  operatingStartHour = 8,
  operatingEndHour = 21,
): DailyTimelineSegment[] {
  const minBookedStart = bookedSlots.reduce(
    (min, slot) => Math.min(min, slot.startMinutesFromMidnight),
    operatingStartHour * 60,
  );
  const maxBookedEnd = bookedSlots.reduce(
    (max, slot) => Math.max(max, slot.endMinutesFromMidnight),
    operatingEndHour * 60,
  );

  const windowStart = Math.min(operatingStartHour * 60, minBookedStart);
  const windowEnd = Math.max(operatingEndHour * 60, maxBookedEnd);

  const segments: DailyTimelineSegment[] = [];
  let cursor = windowStart;

  for (const slot of bookedSlots) {
    if (slot.startMinutesFromMidnight > cursor) {
      segments.push({
        kind: 'available',
        startLabel: formatMinutesToTime(cursor),
        endLabel: formatMinutesToTime(slot.startMinutesFromMidnight),
      });
    }

    const isMaintenance =
      slot.blockType === 'Maintenance' ||
      slot.status === 'Scheduled Maintenance';

    segments.push({
      kind: isMaintenance ? 'maintenance' : 'booked',
      startLabel: slot.startTime,
      endLabel: slot.endTime,
      status: slot.status,
      purpose: slot.purpose,
      bookingId: slot.bookingId,
      ...(isMaintenance && slot.maintenanceReason
        ? { maintenanceReason: slot.maintenanceReason }
        : {}),
      ...(slot.isOwnBooking !== undefined
        ? { isOwnBooking: slot.isOwnBooking }
        : {}),
    });

    cursor = Math.max(cursor, slot.endMinutesFromMidnight);
  }

  if (cursor < windowEnd) {
    segments.push({
      kind: 'available',
      startLabel: formatMinutesToTime(cursor),
      endLabel: formatMinutesToTime(windowEnd),
    });
  }

  return segments;
}

/**
 * Generates an hourly slot matrix (e.g. 08:00–21:00 IST) for a Monday–Sunday week,
 * marking past, maintenance, confirmed, pending, and selectable available slots cleanly.
 */
export function buildWeeklyHourlyMatrix(
  weekDays: readonly CampusWeekDay[],
  spaceId: string,
  bookings: BookingRecord[],
  maintenanceWindows: MaintenanceWindowBlock[] = [],
  options: {
    operatingStartHour?: number;
    operatingEndHour?: number;
    spaceStatus?: SpaceStatus;
    now?: Date;
  } = {},
): WeeklyHourSlotCell[][] {
  const startHour = options.operatingStartHour ?? 8;
  const endHour = options.operatingEndHour ?? 21;
  const nowMs = (options.now ?? new Date()).getTime();
  const isGlobalMaintenance = options.spaceStatus === 'Under Maintenance';

  const matrix: WeeklyHourSlotCell[][] = [];

  for (let hour = startHour; hour < endHour; hour += 1) {
    const startTime = formatMinutesToTime(hour * 60);
    const endTime = formatMinutesToTime((hour + 1) * 60);

    const row: WeeklyHourSlotCell[] = weekDays.map((day) => {
      const dayStartMs = getCampusDayStartMs(day.dateStr);
      if (dayStartMs === null) {
        return {
          bookingDate: day.dateStr,
          startTime,
          endTime,
          kind: 'past',
          isSelectable: false,
          isOwnBooking: false,
        };
      }

      const cellStartMs = dayStartMs + hour * MS_PER_HOUR;
      const cellEndMs = dayStartMs + (hour + 1) * MS_PER_HOUR;

      if (isGlobalMaintenance) {
        return {
          bookingDate: day.dateStr,
          startTime,
          endTime,
          kind: 'space_maintenance',
          isSelectable: false,
          isOwnBooking: false,
          maintenanceReason: 'Space is currently marked Under Maintenance.',
        };
      }

      const overlappingMaintenance = maintenanceWindows.find((windowBlock) => {
        if (windowBlock.spaceId !== spaceId) return false;
        const mStart = parseCampusTimestampMs(windowBlock.startAt);
        const mEnd = parseCampusTimestampMs(windowBlock.endAt);
        if (mStart === null || mEnd === null || mEnd <= mStart) return false;
        return intervalsOverlap(mStart, mEnd, cellStartMs, cellEndMs);
      });

      if (overlappingMaintenance) {
        return {
          bookingDate: day.dateStr,
          startTime,
          endTime,
          kind: 'maintenance',
          isSelectable: false,
          isOwnBooking: false,
          maintenanceReason: overlappingMaintenance.reason,
        };
      }

      const overlappingBookings = bookings.filter((booking) => {
        if (booking.spaceId !== spaceId) return false;
        if (!isBookingBlockingStatus(booking.status)) return false;
        const interval = getTimeIntervalMs(
          booking.bookingDate,
          booking.startTime,
          booking.endTime,
        );
        if (!interval) return false;
        return intervalsOverlap(
          interval.startMs,
          interval.endMs,
          cellStartMs,
          cellEndMs,
        );
      });

      if (overlappingBookings.length > 0) {
        const confirmed = overlappingBookings.find(
          (b) => b.status === 'Confirmed',
        );
        const target = confirmed ?? overlappingBookings[0];
        return {
          bookingDate: day.dateStr,
          startTime,
          endTime,
          kind: confirmed ? 'confirmed' : 'pending',
          isSelectable: false,
          isOwnBooking: overlappingBookings.some((b) => Boolean(b.isOwnBooking)),
          ...(target.purpose ? {} : {}),
        };
      }

      if (cellStartMs <= nowMs) {
        return {
          bookingDate: day.dateStr,
          startTime,
          endTime,
          kind: 'past',
          isSelectable: false,
          isOwnBooking: false,
        };
      }

      return {
        bookingDate: day.dateStr,
        startTime,
        endTime,
        kind: 'available',
        isSelectable: true,
        isOwnBooking: false,
      };
    });

    matrix.push(row);
  }

  return matrix;
}

/**
 * Checks if a campus space is both generally active/available and conflict-free for the requested slot.
 */
export function isSpaceAvailableForSlot(
  space: CampusSpace,
  bookingDate: string,
  startTime: string,
  endTime: string,
  bookings: BookingRecord[],
  maintenanceWindows: MaintenanceWindowBlock[] = [],
): boolean {
  if (space.status !== 'Available') return false;

  return checkSpaceAvailability(
    {
      spaceId: space.id,
      bookingDate,
      startTime,
      endTime,
    },
    bookings,
    maintenanceWindows,
  ).available;
}
