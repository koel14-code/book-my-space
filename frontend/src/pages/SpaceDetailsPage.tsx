import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Layers,
  MapPin,
  RefreshCw,
  SearchX,
  Sparkles,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  SpaceCard,
  SpaceWeeklyCalendar,
} from '@/components/common';
import type { SelectableTimeSlot } from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '@/components/ui';
import {
  useSpaceAvailability,
  useSpacesWindowAvailability,
} from '@/hooks/useSpaceAvailability';
import { fetchSpaceById, fetchSpaces } from '@/services/spaceService';
import type { CampusSpace } from '@/types/space';
import {
  addCampusDays,
  formatCampusDate,
  formatCampusTimeRange,
  formatMinutesToTime,
  getCampusNowMinutesOnDate,
  getCampusWeekDates,
  isSlotWindowInPast,
  isValidCommittedCampusDate,
} from '@/utils/bookingAvailability';
import { getSlotPrefillLocationState } from '@/utils/bookingFilters';
import { getLocalTodayDateString } from '@/utils/bookingValidation';
import { getAlternativeSpaceRecommendationsForSpace } from '@/utils/spaceFilters';

function getInitialAltTimeRange(todayDateStr: string): {
  defaultDate: string;
  startTime: string;
  endTime: string;
} {
  const nowMinutes = getCampusNowMinutesOnDate(todayDateStr) ?? 9 * 60;
  const nextHour = Math.floor(nowMinutes / 60) + 1;
  if (nextHour >= 23) {
    return {
      defaultDate: addCampusDays(todayDateStr, 1),
      startTime: '09:00',
      endTime: '10:00',
    };
  }

  return {
    defaultDate: todayDateStr,
    startTime: formatMinutesToTime(nextHour * 60),
    endTime: formatMinutesToTime((nextHour + 1) * 60),
  };
}

/**
 * Detailed view for a single campus space loaded from Supabase, including facilities,
 * permitted activities, local availability overview, and alternative suggestions.
 */
export function SpaceDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const todayDateStr = getLocalTodayDateString();
  const initialAltWindow = useMemo(
    () => getInitialAltTimeRange(todayDateStr),
    [todayDateStr],
  );
  const [weekAnchorDate, setWeekAnchorDate] = useState(
    initialAltWindow.defaultDate,
  );
  const [selectedDate, setSelectedDate] = useState(
    initialAltWindow.defaultDate,
  );
  const [altDate, setAltDate] = useState(initialAltWindow.defaultDate);
  const [altDateInput, setAltDateInput] = useState(
    initialAltWindow.defaultDate,
  );
  const [altStartTime, setAltStartTime] = useState(initialAltWindow.startTime);
  const [altEndTime, setAltEndTime] = useState(initialAltWindow.endTime);

  const weekRange = useMemo(
    () => getCampusWeekDates(weekAnchorDate),
    [weekAnchorDate],
  );

  const requestIdRef = useRef(0);
  const [space, setSpace] = useState<CampusSpace | null>(null);
  const [allSpaces, setAllSpaces] = useState<CampusSpace[]>([]);
  const [alternativesLoaded, setAlternativesLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const {
    bookings,
    maintenanceWindows,
    isLoading: isAvailabilityLoading,
    error: availabilityError,
    refresh: refreshAvailability,
  } = useSpaceAvailability(
    space,
    weekRange.weekStartDate,
    weekRange.weekEndDate,
  );

  const altCheckDate = isValidCommittedCampusDate(altDate)
    ? altDate
    : initialAltWindow.defaultDate;

  const {
    availabilityBySpaceDbId: altAvailabilityByDbId,
    isActive: isAltWindowActive,
    isLoading: isAltAvailabilityLoading,
    error: altAvailabilityError,
    refresh: refreshAltAvailability,
  } = useSpacesWindowAvailability(altCheckDate, altStartTime, altEndTime);

  const handleAltDateChange = (nextDateValue: string) => {
    setAltDateInput(nextDateValue);
    if (isValidCommittedCampusDate(nextDateValue)) {
      setAltDate(nextDateValue);
    }
  };

  const handleAltDateBlur = () => {
    if (!isValidCommittedCampusDate(altDateInput)) {
      setAltDateInput(altCheckDate);
    }
  };

  const isAltWindowPast = useMemo(() => {
    if (!isAltWindowActive) return false;
    const hasServerPast = Array.from(altAvailabilityByDbId.values()).some(
      (item) => item.conflictType === 'past_slot',
    );
    return (
      hasServerPast ||
      isSlotWindowInPast(altCheckDate, altStartTime, altEndTime)
    );
  }, [
    isAltWindowActive,
    altAvailabilityByDbId,
    altCheckDate,
    altStartTime,
    altEndTime,
  ]);

  const loadSpaceDetails = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (!id) {
      setSpace(null);
      setAllSpaces([]);
      setAlternativesLoaded(false);
      setLoadError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    setAllSpaces([]);
    setAlternativesLoaded(false);

    let resolvedSpace: CampusSpace | null = null;

    try {
      resolvedSpace = await fetchSpaceById(id);
      if (currentRequestId !== requestIdRef.current) return;
      setSpace(resolvedSpace);
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;
      setSpace(null);
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load space details from Supabase.',
      );
      return;
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }

    if (!resolvedSpace) {
      return;
    }

    try {
      const allSpacesResult = await fetchSpaces();
      if (currentRequestId !== requestIdRef.current) return;
      setAllSpaces(allSpacesResult);
      setAlternativesLoaded(true);
    } catch {
      if (currentRequestId !== requestIdRef.current) return;
      setAllSpaces([]);
      setAlternativesLoaded(false);
    }
  }, [id]);

  useEffect(() => {
    void loadSpaceDetails();
  }, [loadSpaceDetails]);

  const alternativeSpaces = useMemo(() => {
    if (
      !space ||
      !alternativesLoaded ||
      !isAltWindowActive ||
      isAltAvailabilityLoading ||
      Boolean(altAvailabilityError) ||
      isAltWindowPast
    ) {
      return [];
    }

    return getAlternativeSpaceRecommendationsForSpace(space, allSpaces, 8)
      .filter(
        (rec) =>
          Boolean(rec.space.dbId) &&
          altAvailabilityByDbId.get(rec.space.dbId!)?.isAvailable === true,
      )
      .slice(0, 3);
  }, [
    space,
    allSpaces,
    alternativesLoaded,
    isAltWindowActive,
    isAltAvailabilityLoading,
    altAvailabilityError,
    isAltWindowPast,
    altAvailabilityByDbId,
  ]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <LoadingState size="lg" message="Loading space details..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load space details"
          description={loadError}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={() => void loadSpaceDetails()}
              >
                Try Again
              </Button>
              <Link to="/spaces">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Back to Discover Spaces
                </Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  if (!space) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={SearchX}
          heading="Campus space not found"
          description="The requested space does not exist or is currently inactive."
          action={
            <Link to="/spaces">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<ArrowLeft className="h-4 w-4" />}
              >
                Back to Discover Spaces
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const handleViewDetails = (target: CampusSpace) => {
    navigate(`/spaces/${target.id}`);
  };

  const syncAltDateWithCalendar = (calendarDate: string) => {
    const synced =
      calendarDate >= todayDateStr ? calendarDate : initialAltWindow.defaultDate;
    setAltDate(synced);
    setAltDateInput(synced);
  };

  const handleSelectCalendarDate = (dateStr: string) => {
    setSelectedDate(dateStr);
    syncAltDateWithCalendar(dateStr);
  };

  const handlePreviousWeek = () => {
    const prevMonday = addCampusDays(weekRange.weekStartDate, -7);
    setWeekAnchorDate(prevMonday);
    setSelectedDate(prevMonday);
    syncAltDateWithCalendar(prevMonday);
  };

  const handleNextWeek = () => {
    const nextMonday = addCampusDays(weekRange.weekStartDate, 7);
    setWeekAnchorDate(nextMonday);
    setSelectedDate(nextMonday);
    syncAltDateWithCalendar(nextMonday);
  };

  const handleCurrentWeek = () => {
    const currentToday = getLocalTodayDateString();
    setWeekAnchorDate(currentToday);
    setSelectedDate(currentToday);
    syncAltDateWithCalendar(currentToday);
  };

  const handleSelectSlot = (slot: SelectableTimeSlot) => {
    navigate(`/spaces/${space.id}/book`, {
      state: getSlotPrefillLocationState({
        spaceId: space.id,
        bookingDate: slot.bookingDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
      }),
    });
  };

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          to="/spaces"
          className="inline-flex items-center gap-1.5 text-caption font-semibold text-primary transition-colors hover:text-primary-hover"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Discover Campus Spaces
        </Link>

        <PageHeader
          badge={
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-pill border border-blue-200 bg-blue-50 px-3 py-0.5 text-caption font-semibold text-primary">
                {space.category}
              </span>
              <span className="text-caption font-semibold text-muted">
                Code: {space.code}
              </span>
              <StatusBadge status={space.status} size="sm" />
            </div>
          }
          title={space.name}
          description={`${space.building} · ${space.floor} · Capacity up to ${space.capacity} seats`}
          actions={
            <Button
              variant="primary"
              size="md"
              leftIcon={<CalendarPlus className="h-4 w-4" />}
              onClick={() => navigate(`/spaces/${space.id}/book`)}
            >
              Request Booking
            </Button>
          }
        />
      </div>

      {/* Main Details Layout */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Visual Placeholder, Description & Permitted Activities */}
        <div className="space-y-6 lg:col-span-8">
          {/* Space Visual Preview */}
          <div className="relative overflow-hidden rounded-panel border border-white/[0.1] bg-gradient-to-br from-[#091020] via-[#0D1526] to-[#131D33] p-6 text-slate-100 shadow-card-hover sm:p-8">
            <svg
              aria-hidden="true"
              viewBox="0 0 280 180"
              className="pointer-events-none absolute -right-6 -bottom-6 hidden h-44 w-64 text-cyan-400 opacity-15 sm:block"
              fill="none"
            >
              <rect x="20" y="20" width="100" height="140" rx="12" stroke="currentColor" strokeWidth="2" />
              <rect x="136" y="48" width="124" height="112" rx="12" stroke="currentColor" strokeWidth="2" />
              <path d="M44 56h52M44 84h52M160 80h76M160 112h54" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {space.imageUrl ? (
              <img
                src={space.imageUrl}
                alt={`${space.name} in ${space.building}`}
                className="relative z-10 h-56 w-full rounded-card object-cover shadow-md"
              />
            ) : (
              <div className="relative z-10 flex min-h-48 flex-col justify-between gap-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/[0.14] bg-[#060B18]/75 px-3 py-1 text-caption font-medium text-slate-200 backdrop-blur-xs">
                    <MapPin className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                    {space.building} · {space.floor}
                  </span>
                  <span className="rounded-md border border-cyan-400/25 bg-cyan-400/10 px-2.5 py-1 font-mono text-caption font-semibold text-cyan-300">
                    {space.code}
                  </span>
                </div>
                <div className="space-y-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-cyan-300">
                    Campus Space Preview
                  </p>
                  <p className="text-xl font-bold text-slate-100 sm:text-2xl">{space.name}</p>
                  <p className="text-body text-slate-300">
                    {space.category} · {space.capacity} seats
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Description */}
          <section className="space-y-3 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-section-title font-semibold text-navy">
              Space Overview
            </h2>
            <p className="text-body leading-relaxed text-slate-600">
              {space.description}
            </p>
          </section>

          {/* Permitted Activities */}
          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-section-title font-semibold text-navy">
              Permitted Activities
            </h2>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {space.permittedActivities.map((activity) => (
                <li
                  key={activity}
                  className="flex items-center gap-2.5 rounded-control border border-border/80 bg-surface px-3.5 py-2.5 text-body text-slate-700"
                >
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-success"
                    aria-hidden="true"
                  />
                  <span>{activity}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Weekly Availability Calendar (Monday – Sunday IST) */}
          <SpaceWeeklyCalendar
            space={space}
            weekRange={weekRange}
            selectedDate={selectedDate}
            onSelectDate={handleSelectCalendarDate}
            onPreviousWeek={handlePreviousWeek}
            onNextWeek={handleNextWeek}
            onCurrentWeek={handleCurrentWeek}
            bookings={bookings}
            maintenanceWindows={maintenanceWindows}
            isLoading={isAvailabilityLoading}
            error={availabilityError}
            onRetry={() => void refreshAvailability()}
            onSelectSlot={handleSelectSlot}
          />
        </div>

        {/* Right Column: Sticky Key Specifications, Action & Facilities */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <section className="space-y-4 rounded-panel border border-slate-200/90 bg-white p-6 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-card-title font-bold text-navy">
                Space Specifications
              </h2>
              <StatusBadge status={space.status} size="sm" />
            </div>
            <dl className="space-y-3 text-body">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="flex items-center gap-2 text-muted">
                  <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  Building
                </dt>
                <dd className="font-medium text-navy">{space.building}</dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="flex items-center gap-2 text-muted">
                  <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                  Floor
                </dt>
                <dd className="font-medium text-navy">{space.floor}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-muted">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  Capacity
                </dt>
                <dd className="tabular-nums font-semibold text-navy">
                  {space.capacity} seats
                </dd>
              </div>
            </dl>
            <div className="border-t border-slate-100 pt-3">
              <Button
                variant="primary"
                size="md"
                fullWidth
                leftIcon={<CalendarPlus className="h-4 w-4" />}
                onClick={() => navigate(`/spaces/${space.id}/book`)}
              >
                Request Booking
              </Button>
            </div>
          </section>

          <section className="space-y-3 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-card-title font-semibold text-navy">
              Available Facilities
            </h2>
            {space.facilities.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {space.facilities.map((facility) => (
                  <li
                    key={facility}
                    className="rounded-control border border-blue-100 bg-blue-50/70 px-3 py-1.5 text-caption font-medium text-navy"
                  >
                    {facility}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-caption text-muted">
                No facilities listed for this space.
              </p>
            )}
          </section>
        </aside>
      </div>

      {/* Live Slot-Verified Alternative Matching Spaces */}
      {alternativesLoaded && (
        <section
          aria-label="Live available alternative spaces"
          className="space-y-4 border-t border-border pt-8"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-blue-50 text-primary ring-1 ring-blue-100">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-section-title font-semibold text-navy">
                  {space.status === 'Available'
                    ? 'Similar Live-Available Spaces'
                    : 'Available Alternative Spaces'}
                </h2>
                <p className="text-body text-muted">
                  Checked live against existing bookings and scheduled
                  maintenance for {formatCampusDate(altCheckDate)} (
                  {formatCampusTimeRange(altStartTime, altEndTime)}).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 rounded-card border border-border bg-surface p-3 sm:w-auto sm:grid-cols-3">
              <div>
                <label
                  htmlFor="alt-check-date"
                  className="mb-1 block text-[11px] font-semibold text-muted"
                >
                  Check Date (IST)
                </label>
                <input
                  id="alt-check-date"
                  type="date"
                  min={todayDateStr}
                  value={altDateInput}
                  onChange={(event) => handleAltDateChange(event.target.value)}
                  onBlur={handleAltDateBlur}
                  className="h-9 w-full rounded-control border border-border bg-white px-2.5 text-caption font-medium text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div>
                <label
                  htmlFor="alt-start-time"
                  className="mb-1 block text-[11px] font-semibold text-muted"
                >
                  Check Start (IST)
                </label>
                <input
                  id="alt-start-time"
                  type="time"
                  value={altStartTime}
                  onChange={(event) => setAltStartTime(event.target.value)}
                  className="h-9 w-full rounded-control border border-border bg-white px-2.5 text-caption font-medium text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div>
                <label
                  htmlFor="alt-end-time"
                  className="mb-1 block text-[11px] font-semibold text-muted"
                >
                  Check End (IST)
                </label>
                <input
                  id="alt-end-time"
                  type="time"
                  value={altEndTime}
                  onChange={(event) => setAltEndTime(event.target.value)}
                  className="h-9 w-full rounded-control border border-border bg-white px-2.5 text-caption font-medium text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>
          </div>

          {!isAltWindowActive ? (
            <p className="text-caption text-muted">
              Select distinct start and end times above to verify live
              alternative spaces.
            </p>
          ) : isAltAvailabilityLoading ? (
            <LoadingState
              size="sm"
              message="Verifying live slot availability for similar spaces..."
            />
          ) : altAvailabilityError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-caption text-danger"
            >
              <span>{altAvailabilityError}</span>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void refreshAltAvailability()}
              >
                Retry Check
              </Button>
            </div>
          ) : isAltWindowPast ? (
            <p className="rounded-control border border-amber-200 bg-amber-50 px-4 py-3 text-caption text-amber-900">
              Selected alternative window ({formatCampusDate(altCheckDate)} ·{' '}
              {formatCampusTimeRange(altStartTime, altEndTime)}) has already
              passed in Asia/Kolkata time. Choose a future time range to check
              open alternatives.
            </p>
          ) : alternativeSpaces.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {alternativeSpaces.map((rec) => (
                <SpaceCard
                  key={rec.space.id}
                  space={rec.space}
                  fitNote={rec.fitNote}
                  slotStatusLabel={`Open ${formatCampusTimeRange(altStartTime, altEndTime)}`}
                  onViewDetails={handleViewDetails}
                  secondaryActionLabel="Book Slot"
                  onSecondaryAction={(target) =>
                    navigate(`/spaces/${target.id}/book`, {
                      state: getSlotPrefillLocationState({
                        spaceId: target.id,
                        bookingDate: altCheckDate,
                        startTime: altStartTime,
                        endTime: altEndTime,
                      }),
                    })
                  }
                />
              ))}
            </div>
          ) : (
            <p className="rounded-control border border-border bg-surface px-4 py-3 text-caption text-muted">
              No similar alternative spaces are open for{' '}
              {formatCampusDate(altCheckDate)} (
              {formatCampusTimeRange(altStartTime, altEndTime)}). Try another
              date or time window.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
