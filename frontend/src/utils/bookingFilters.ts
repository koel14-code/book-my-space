import { BOOKING_PURPOSE_OPTIONS } from '@/data/bookingPolicies';
import type {
  BookingPurposeOption,
  BookingRecord,
  BookingStatusFilter,
  SlotPrefill,
  SlotPrefillLocationState,
} from '@/types/booking';
import {
  formatMinutesToTime,
  parseCampusDateParts,
  parseTimeToMinutes,
} from '@/utils/bookingAvailability';
import { getBookingEndDateTime } from '@/utils/bookingEligibility';

export interface MyBookingsFilters {
  query: string;
  status: BookingStatusFilter;
  dateFrom: string;
  dateTo: string;
}

export const DEFAULT_MY_BOOKINGS_FILTERS: MyBookingsFilters = {
  query: '',
  status: 'All',
  dateFrom: '',
  dateTo: '',
};

/**
 * Sanitized non-sensitive booking details carried via router state for Book Again.
 * Intentionally excludes bookingDate, attachments, status, and review metadata.
 */
export interface BookAgainPrefill {
  sourceBookingId: string;
  sourceReferenceCode?: string;
  spaceId: string;
  startTime: string;
  endTime: string;
  participantCount: string;
  purpose: BookingPurposeOption | '';
  customPurpose: string;
  additionalNotes: string;
}

export interface BookAgainLocationState {
  bookAgainPrefill: BookAgainPrefill;
}

const BOOKING_PURPOSE_SET = new Set<string>(BOOKING_PURPOSE_OPTIONS);

function normalizePurposeForPrefill(
  purpose: string,
  customPurpose?: string,
): { purpose: BookingPurposeOption | ''; customPurpose: string } {
  const trimmedCustom = (customPurpose ?? '').trim();
  const trimmedPurpose = purpose.trim();

  if (trimmedCustom) {
    return {
      purpose: 'Other',
      customPurpose: trimmedCustom.slice(0, 200),
    };
  }

  if (trimmedPurpose && trimmedPurpose !== 'Other' && BOOKING_PURPOSE_SET.has(trimmedPurpose)) {
    return {
      purpose: trimmedPurpose as BookingPurposeOption,
      customPurpose: '',
    };
  }

  if (trimmedPurpose && trimmedPurpose !== 'Other') {
    return {
      purpose: 'Other',
      customPurpose: trimmedPurpose.slice(0, 200),
    };
  }

  return {
    purpose: '',
    customPurpose: '',
  };
}

/**
 * Returns true when any My Bookings search, status, or date filter is active.
 */
export function hasActiveBookingFilters(filters: MyBookingsFilters): boolean {
  return Boolean(
    filters.query.trim() ||
      filters.status !== 'All' ||
      filters.dateFrom.trim() ||
      filters.dateTo.trim(),
  );
}

/**
 * Checks whether a valid date range has an inverted start/end bound.
 */
export function isDateRangeInverted(dateFrom: string, dateTo: string): boolean {
  const normalizedFrom = dateFrom.trim();
  const normalizedTo = dateTo.trim();
  if (!normalizedFrom || !normalizedTo) return false;
  if (!parseCampusDateParts(normalizedFrom) || !parseCampusDateParts(normalizedTo)) {
    return false;
  }
  return normalizedFrom > normalizedTo;
}

/**
 * Filters user bookings by space name/booking ID query, status, and booking date/range.
 */
export function filterMyBookings(
  bookings: readonly BookingRecord[],
  filters: MyBookingsFilters,
): BookingRecord[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const normalizedFrom = filters.dateFrom.trim();
  const normalizedTo = filters.dateTo.trim();

  const hasValidFrom = Boolean(normalizedFrom && parseCampusDateParts(normalizedFrom));
  const hasValidTo = Boolean(normalizedTo && parseCampusDateParts(normalizedTo));

  if (isDateRangeInverted(normalizedFrom, normalizedTo)) {
    return [];
  }

  return bookings.filter((booking) => {
    if (filters.status !== 'All' && booking.status !== filters.status) {
      return false;
    }

    if (hasValidFrom && booking.bookingDate < normalizedFrom) {
      return false;
    }

    if (hasValidTo && booking.bookingDate > normalizedTo) {
      return false;
    }

    if (normalizedQuery) {
      const spaceNameMatch = booking.spaceName
        .toLowerCase()
        .includes(normalizedQuery);
      const referenceMatch = (booking.referenceCode ?? '')
        .toLowerCase()
        .includes(normalizedQuery);
      const idMatch = booking.id.toLowerCase().includes(normalizedQuery);

      if (!spaceNameMatch && !referenceMatch && !idMatch) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Determines whether a previous booking is eligible for the Book Again shortcut:
 * cancelled bookings, rejected bookings, or past bookings whose scheduled IST end
 * time has passed (never active upcoming reservations).
 */
export function isBookingEligibleForBookAgain(
  booking: BookingRecord,
  now: Date = new Date(),
): boolean {
  if (!booking.spaceId || !booking.spaceId.trim()) {
    return false;
  }

  if (booking.status === 'Cancelled' || booking.status === 'Rejected') {
    return true;
  }

  const endDateTime = getBookingEndDateTime(booking);
  if (!endDateTime) {
    return false;
  }

  return endDateTime.getTime() <= now.getTime();
}

/**
 * Builds sanitized, non-sensitive prefill details for navigating to the booking form.
 * Never carries past dates, permission-letter files, status, or review history.
 */
export function buildBookAgainPrefill(booking: BookingRecord): BookAgainPrefill {
  const startMinutes = parseTimeToMinutes(booking.startTime);
  const endMinutes = parseTimeToMinutes(booking.endTime);
  const hasValidTimePair =
    startMinutes !== null && endMinutes !== null && endMinutes !== startMinutes;

  const normalizedPurpose = normalizePurposeForPrefill(
    booking.purpose,
    booking.customPurpose,
  );

  const participantCount =
    Number.isInteger(booking.participantCount) && booking.participantCount > 0
      ? String(booking.participantCount)
      : '';

  return {
    sourceBookingId: booking.referenceCode ?? booking.id,
    ...(booking.referenceCode
      ? { sourceReferenceCode: booking.referenceCode }
      : {}),
    spaceId: booking.spaceId,
    startTime: hasValidTimePair ? formatMinutesToTime(startMinutes) : '',
    endTime: hasValidTimePair ? formatMinutesToTime(endMinutes) : '',
    participantCount,
    purpose: normalizedPurpose.purpose,
    customPurpose: normalizedPurpose.customPurpose,
    additionalNotes: (booking.additionalNotes ?? '').trim().slice(0, 1000),
  };
}

/**
 * Wraps sanitized Book Again prefill into router navigation state.
 */
export function getBookAgainLocationState(
  booking: BookingRecord,
): BookAgainLocationState {
  return {
    bookAgainPrefill: buildBookAgainPrefill(booking),
  };
}

/**
 * Safely parses and validates Book Again router state without throwing on malformed values.
 */
export function parseBookAgainLocationState(
  state: unknown,
): BookAgainPrefill | null {
  if (!state || typeof state !== 'object') {
    return null;
  }

  const raw = (state as { bookAgainPrefill?: unknown }).bookAgainPrefill;
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const candidate = raw as Partial<BookAgainPrefill>;
  if (typeof candidate.spaceId !== 'string' || !candidate.spaceId.trim()) {
    return null;
  }

  const startMinutes =
    typeof candidate.startTime === 'string'
      ? parseTimeToMinutes(candidate.startTime)
      : null;
  const endMinutes =
    typeof candidate.endTime === 'string'
      ? parseTimeToMinutes(candidate.endTime)
      : null;
  const hasValidTimePair =
    startMinutes !== null && endMinutes !== null && endMinutes !== startMinutes;

  const parsedCount =
    typeof candidate.participantCount === 'string' &&
    /^\d+$/.test(candidate.participantCount.trim()) &&
    Number(candidate.participantCount.trim()) > 0
      ? candidate.participantCount.trim()
      : '';

  const normalizedPurpose = normalizePurposeForPrefill(
    typeof candidate.purpose === 'string' ? candidate.purpose : '',
    typeof candidate.customPurpose === 'string' ? candidate.customPurpose : '',
  );

  return {
    sourceBookingId:
      typeof candidate.sourceBookingId === 'string'
        ? candidate.sourceBookingId.trim()
        : '',
    ...(typeof candidate.sourceReferenceCode === 'string' &&
    candidate.sourceReferenceCode.trim()
      ? { sourceReferenceCode: candidate.sourceReferenceCode.trim() }
      : {}),
    spaceId: candidate.spaceId.trim(),
    startTime: hasValidTimePair ? formatMinutesToTime(startMinutes) : '',
    endTime: hasValidTimePair ? formatMinutesToTime(endMinutes) : '',
    participantCount: parsedCount,
    purpose: normalizedPurpose.purpose,
    customPurpose: normalizedPurpose.customPurpose,
    additionalNotes:
      typeof candidate.additionalNotes === 'string'
        ? candidate.additionalNotes.trim().slice(0, 1000)
        : '',
  };
}

/**
 * Builds router state for jumping from a clickable calendar/discovery slot into BookingFormPage.
 */
export function getSlotPrefillLocationState(
  prefill: SlotPrefill,
): SlotPrefillLocationState {
  return {
    slotPrefill: prefill,
  };
}

/**
 * Safely parses clickable-slot router state into validated YYYY-MM-DD / HH:mm fields.
 * Never overrides space approval or permission-letter rules.
 */
export function parseSlotPrefillLocationState(
  state: unknown,
): SlotPrefill | null {
  if (!state || typeof state !== 'object') {
    return null;
  }

  const raw = (state as { slotPrefill?: unknown }).slotPrefill;
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const candidate = raw as Partial<SlotPrefill>;
  if (typeof candidate.spaceId !== 'string' || !candidate.spaceId.trim()) {
    return null;
  }
  if (
    typeof candidate.bookingDate !== 'string' ||
    !parseCampusDateParts(candidate.bookingDate)
  ) {
    return null;
  }

  const startMinutes =
    typeof candidate.startTime === 'string'
      ? parseTimeToMinutes(candidate.startTime)
      : null;
  const endMinutes =
    typeof candidate.endTime === 'string'
      ? parseTimeToMinutes(candidate.endTime)
      : null;

  if (
    startMinutes === null ||
    endMinutes === null ||
    endMinutes === startMinutes
  ) {
    return null;
  }

  return {
    spaceId: candidate.spaceId.trim(),
    bookingDate: candidate.bookingDate.trim(),
    startTime: formatMinutesToTime(startMinutes),
    endTime: formatMinutesToTime(endMinutes),
  };
}
