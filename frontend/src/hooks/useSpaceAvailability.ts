import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  BookingServiceError,
  fetchSpaceScheduleRange,
  fetchSpacesAvailabilityForWindow,
  mapScheduleBlocksToAvailabilityState,
} from '@/services/bookingService';
import type {
  BookingRecord,
  MaintenanceWindowBlock,
  SpaceScheduleBlock,
  SpacesWindowAvailabilityItem,
} from '@/types/booking';
import type { CampusSpace } from '@/types/space';
import {
  isValidCommittedCampusDate,
  parseTimeToMinutes,
} from '@/utils/bookingAvailability';

export interface UseSpaceAvailabilityResult {
  blocks: SpaceScheduleBlock[];
  bookings: BookingRecord[];
  maintenanceWindows: MaintenanceWindowBlock[];
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Loads live, privacy-safe bookings and scheduled maintenance blocks across a
 * bounded campus date range (`startDate`..`endDate`, default single day) via
 * `get_space_schedule_range`, guarding against stale async responses.
 */
export function useSpaceAvailability(
  space: CampusSpace | null,
  startDate: string,
  endDate?: string,
): UseSpaceAvailabilityResult {
  const { session, isLoading: isAuthLoading } = useAuth();
  const requestIdRef = useRef(0);
  const resolvedEndDate = endDate ?? startDate;

  const [blocks, setBlocks] = useState<SpaceScheduleBlock[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [maintenanceWindows, setMaintenanceWindows] = useState<
    MaintenanceWindowBlock[]
  >([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const hasValidRangeDates = Boolean(
    isValidCommittedCampusDate(startDate) &&
      isValidCommittedCampusDate(resolvedEndDate),
  );

  const loadAvailability = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (!space || !hasValidRangeDates) {
      setBlocks([]);
      setBookings([]);
      setMaintenanceWindows([]);
      setError(null);
      setIsLoading(false);
      return;
    }

    if (isAuthLoading) {
      setIsLoading(true);
      setError(null);
      return;
    }

    if (!session) {
      setBlocks([]);
      setBookings([]);
      setMaintenanceWindows([]);
      setError('Please sign in again to inspect live space availability.');
      setIsLoading(false);
      return;
    }

    if (!space.dbId) {
      setBlocks([]);
      setBookings([]);
      setMaintenanceWindows([]);
      setError(
        'Space database identifier is unavailable for availability lookup.',
      );
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const resultBlocks = await fetchSpaceScheduleRange(
        space.dbId,
        startDate,
        resolvedEndDate,
      );
      if (currentRequestId !== requestIdRef.current) return;

      const mapped = mapScheduleBlocksToAvailabilityState(
        resultBlocks,
        space.id,
      );
      setBlocks(resultBlocks);
      setBookings(mapped.bookings);
      setMaintenanceWindows(mapped.maintenanceWindows);
    } catch (err) {
      if (currentRequestId !== requestIdRef.current) return;

      setBlocks([]);
      setBookings([]);
      setMaintenanceWindows([]);
      if (err instanceof BookingServiceError) {
        setError(err.message);
      } else {
        setError(
          'Unable to load live availability from Supabase. Please try again.',
        );
      }
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    space,
    startDate,
    resolvedEndDate,
    hasValidRangeDates,
    session,
    isAuthLoading,
  ]);

  useEffect(() => {
    void loadAvailability();
  }, [loadAvailability]);

  return {
    blocks,
    bookings,
    maintenanceWindows,
    isLoading,
    error,
    refresh: loadAvailability,
  };
}

export interface UseSpacesWindowAvailabilityResult {
  availabilityBySpaceDbId: ReadonlyMap<string, SpacesWindowAvailabilityItem>;
  isActive: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const EMPTY_WINDOW_AVAILABILITY_MAP: ReadonlyMap<
  string,
  SpacesWindowAvailabilityItem
> = new Map();

/**
 * Evaluates live availability across all active campus spaces for a requested
 * Asia/Kolkata date + time slot via `get_spaces_availability_for_window`.
 */
export function useSpacesWindowAvailability(
  bookingDate: string,
  startTime: string,
  endTime: string,
): UseSpacesWindowAvailabilityResult {
  const { session, isLoading: isAuthLoading } = useAuth();
  const requestIdRef = useRef(0);

  const isWindowComplete = Boolean(
    isValidCommittedCampusDate(bookingDate) &&
      (() => {
        const s = parseTimeToMinutes(startTime);
        const e = parseTimeToMinutes(endTime);
        return s !== null && e !== null && s !== e;
      })(),
  );

  const expectedWindowKey = isWindowComplete
    ? `${bookingDate.trim()}|${startTime.trim()}|${endTime.trim()}`
    : '';

  const [resolvedResult, setResolvedResult] = useState<{
    windowKey: string;
    map: ReadonlyMap<string, SpacesWindowAvailabilityItem>;
  }>(() => ({ windowKey: '', map: new Map() }));
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [resolvedError, setResolvedError] = useState<{
    windowKey: string;
    message: string | null;
  }>({ windowKey: '', message: null });

  const loadWindowAvailability = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (!isWindowComplete) {
      setResolvedResult({ windowKey: '', map: new Map() });
      setResolvedError({ windowKey: '', message: null });
      setIsLoading(false);
      return;
    }

    if (isAuthLoading) {
      setIsLoading(true);
      setResolvedError({ windowKey: expectedWindowKey, message: null });
      return;
    }

    if (!session) {
      setResolvedResult({ windowKey: expectedWindowKey, map: new Map() });
      setResolvedError({
        windowKey: expectedWindowKey,
        message:
          'Sign in to filter campus spaces by live time-slot availability.',
      });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setResolvedError({ windowKey: expectedWindowKey, message: null });

    try {
      const items = await fetchSpacesAvailabilityForWindow(
        bookingDate,
        startTime,
        endTime,
      );
      if (currentRequestId !== requestIdRef.current) return;

      const map = new Map<string, SpacesWindowAvailabilityItem>();
      for (const item of items) {
        map.set(item.spaceId, item);
      }
      setResolvedResult({ windowKey: expectedWindowKey, map });
      setResolvedError({ windowKey: expectedWindowKey, message: null });
    } catch (err) {
      if (currentRequestId !== requestIdRef.current) return;

      setResolvedResult({ windowKey: expectedWindowKey, map: new Map() });
      setResolvedError({
        windowKey: expectedWindowKey,
        message:
          err instanceof BookingServiceError
            ? err.message
            : 'Unable to check live availability for the selected window. Please try again.',
      });
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    isWindowComplete,
    expectedWindowKey,
    bookingDate,
    startTime,
    endTime,
    session,
    isAuthLoading,
  ]);

  useEffect(() => {
    void loadWindowAvailability();
  }, [loadWindowAvailability]);

  const currentError =
    resolvedError.windowKey === expectedWindowKey ? resolvedError.message : null;
  const isSynced =
    !isWindowComplete ||
    resolvedResult.windowKey === expectedWindowKey ||
    currentError !== null;
  const effectiveLoading = isWindowComplete && (isLoading || !isSynced);
  const currentMap =
    isWindowComplete && resolvedResult.windowKey === expectedWindowKey
      ? resolvedResult.map
      : EMPTY_WINDOW_AVAILABILITY_MAP;

  return {
    availabilityBySpaceDbId: currentMap,
    isActive: isWindowComplete,
    isLoading: effectiveLoading,
    error: currentError,
    refresh: loadWindowAvailability,
  };
}
