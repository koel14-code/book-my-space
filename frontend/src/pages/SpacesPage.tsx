import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CalendarClock,
  Clock,
  LayoutGrid,
  List,
  RefreshCw,
  RotateCcw,
  SearchX,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SpaceCard } from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  SearchBar,
} from '@/components/ui';
import {
  availabilityOptions,
  capacityOptions,
  discoveryCategories,
} from '@/data/mockSpaces';
import { useSpacesWindowAvailability } from '@/hooks/useSpaceAvailability';
import { fetchFacilities, fetchSpaces } from '@/services/spaceService';
import type {
  AvailabilityFilter,
  CampusSpace,
  DiscoveryCategoryName,
  FacilityRecord,
  SpaceFilters,
} from '@/types/space';
import {
  SLOT_DURATION_PRESETS,
  computeEndTimeForDuration,
  formatCampusTimeRange,
  getCampusDateString,
  getDurationMinutesForRange,
  isSlotWindowInPast,
  isValidCommittedCampusDate,
} from '@/utils/bookingAvailability';
import { getSlotPrefillLocationState } from '@/utils/bookingFilters';
import {
  DEFAULT_SPACE_FILTERS,
  filterSpacesWithWindowAvailability,
  getAlternativeSpaceRecommendationsForFilters,
  getNextSpaceSearchParams,
  hasActiveSpaceFilters,
  hasValidSlotWindowFilter,
  parseSpaceFiltersFromSearchParams,
} from '@/utils/spaceFilters';

const SEARCH_HISTORY_DEBOUNCE_MS = 250;

const PURPOSE_OPTIONS = [
  'Academic Lecture',
  'Group Study',
  'Project Discussion',
  'Workshop',
  'Seminar',
  'Departmental Meeting',
  'Club Activity',
  'Cultural Activity',
] as const;

type ViewMode = 'grid' | 'list';

/**
 * Space Discovery & Search interface backed by live Supabase spaces and facilities data.
 */
export function SpacesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [spaces, setSpaces] = useState<CampusSpace[]>([]);
  const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [preferredDuration, setPreferredDuration] = useState<number | null>(
    null,
  );

  const searchParamsKey = searchParams.toString();

  const filters = useMemo(
    () => parseSpaceFiltersFromSearchParams(searchParams),
    [searchParams],
  );

  const [searchInput, setSearchInput] = useState(filters.query);
  const [slotDateInput, setSlotDateInput] = useState(filters.slotDate);
  const searchDebounceRef = useRef<number | null>(null);
  const latestFiltersRef = useRef(filters);
  const latestSearchParamsRef = useRef(searchParams);

  useEffect(() => {
    latestFiltersRef.current = filters;
    latestSearchParamsRef.current = searchParams;
  }, [filters, searchParams]);

  const clearSearchDebounce = useCallback(() => {
    if (searchDebounceRef.current !== null) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearSearchDebounce();
    setSearchInput(filters.query);
    setSlotDateInput(filters.slotDate);
  }, [searchParamsKey, filters.query, filters.slotDate, clearSearchDebounce]);

  useEffect(() => clearSearchDebounce, [clearSearchDebounce]);

  const commitFilters = useCallback(
    (nextFilters: SpaceFilters) => {
      const nextParams = getNextSpaceSearchParams(
        latestSearchParamsRef.current,
        nextFilters,
      );
      if (!nextParams) return;
      setSearchParams(nextParams, { replace: false });
    },
    [setSearchParams],
  );

  const updateFilters = useCallback(
    (updater: SpaceFilters | ((prev: SpaceFilters) => SpaceFilters)) => {
      clearSearchDebounce();
      const baseFilters: SpaceFilters = {
        ...latestFiltersRef.current,
        query: searchInput,
      };
      const nextFilters =
        typeof updater === 'function' ? updater(baseFilters) : updater;
      commitFilters(nextFilters);
    },
    [clearSearchDebounce, commitFilters, searchInput],
  );

  const handleSearchChange = useCallback(
    (nextQuery: string) => {
      setSearchInput(nextQuery);
      clearSearchDebounce();

      if (nextQuery.trim() === '') {
        commitFilters({ ...latestFiltersRef.current, query: '' });
        return;
      }

      searchDebounceRef.current = window.setTimeout(() => {
        searchDebounceRef.current = null;
        commitFilters({ ...latestFiltersRef.current, query: nextQuery });
      }, SEARCH_HISTORY_DEBOUNCE_MS);
    },
    [clearSearchDebounce, commitFilters],
  );

  const handleSearchSubmit = useCallback(
    (submittedQuery: string) => {
      clearSearchDebounce();
      commitFilters({ ...latestFiltersRef.current, query: submittedQuery });
    },
    [clearSearchDebounce, commitFilters],
  );

  const loadDirectory = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);

    try {
      const [spacesData, facilitiesData] = await Promise.all([
        fetchSpaces(),
        fetchFacilities(),
      ]);
      setSpaces(spacesData);
      setFacilities(facilitiesData);
    } catch (error) {
      setSpaces([]);
      setFacilities([]);
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load campus spaces from Supabase.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const effectiveFilters = useMemo<SpaceFilters>(
    () => ({ ...filters, query: searchInput }),
    [filters, searchInput],
  );

  const todayDateStr = getCampusDateString();

  const {
    availabilityBySpaceDbId,
    isActive: isSlotWindowActive,
    isLoading: isWindowLoading,
    error: windowError,
    refresh: refreshWindowAvailability,
  } = useSpacesWindowAvailability(
    effectiveFilters.slotDate,
    effectiveFilters.slotStartTime,
    effectiveFilters.slotEndTime,
  );

  const hasPartialSlotInput = Boolean(
    (slotDateInput ||
      effectiveFilters.slotStartTime ||
      effectiveFilters.slotEndTime) &&
      (!isValidCommittedCampusDate(slotDateInput) ||
        !hasValidSlotWindowFilter(effectiveFilters)),
  );

  const hasServerPastSlot = useMemo(
    () =>
      Array.from(availabilityBySpaceDbId.values()).some(
        (item) => item.conflictType === 'past_slot',
      ),
    [availabilityBySpaceDbId],
  );

  const isSelectedSlotInPast = Boolean(
    isSlotWindowActive &&
      !isWindowLoading &&
      !windowError &&
      (hasServerPastSlot ||
        isSlotWindowInPast(
          effectiveFilters.slotDate,
          effectiveFilters.slotStartTime,
          effectiveFilters.slotEndTime,
        )),
  );

  const matchedDurationMinutes = useMemo(
    () =>
      getDurationMinutesForRange(
        filters.slotStartTime,
        filters.slotEndTime,
      ),
    [filters.slotStartTime, filters.slotEndTime],
  );

  const isMatchedPresetDuration =
    matchedDurationMinutes !== null &&
    SLOT_DURATION_PRESETS.some(
      (preset) => preset.minutes === matchedDurationMinutes,
    );

  const selectedDurationValue =
    filters.slotStartTime && filters.slotEndTime
      ? isMatchedPresetDuration
        ? String(matchedDurationMinutes)
        : 'custom'
      : preferredDuration !== null
        ? String(preferredDuration)
        : '';

  const buildingOptions = useMemo(() => {
    const unique = new Set<string>();
    for (const space of spaces) {
      if (space.building) unique.add(space.building);
    }
    if (filters.building) unique.add(filters.building);
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [spaces, filters.building]);

  const filteredSpaces = useMemo(
    () =>
      filterSpacesWithWindowAvailability(
        spaces,
        effectiveFilters,
        isSlotWindowActive && !isWindowLoading && !windowError
          ? availabilityBySpaceDbId
          : undefined,
      ),
    [
      spaces,
      effectiveFilters,
      isSlotWindowActive,
      isWindowLoading,
      windowError,
      availabilityBySpaceDbId,
    ],
  );

  const filtersActive = hasActiveSpaceFilters(effectiveFilters);

  const alternativeSpaces = useMemo(() => {
    if (
      spaces.length === 0 ||
      (isSlotWindowActive && (isWindowLoading || Boolean(windowError))) ||
      isSelectedSlotInPast
    ) {
      return [];
    }

    const noResults = filteredSpaces.length === 0;
    const onlyUnavailableResults =
      filteredSpaces.length > 0 &&
      filteredSpaces.every((space) => space.status !== 'Available');

    if (!noResults && !onlyUnavailableResults) return [];

    const candidatePool =
      isSlotWindowActive && !isWindowLoading && !windowError
        ? spaces.filter(
            (candidate) =>
              candidate.dbId &&
              availabilityBySpaceDbId.get(candidate.dbId)?.isAvailable,
          )
        : spaces;

    const excludeIds = new Set(filteredSpaces.map((space) => space.id));
    return getAlternativeSpaceRecommendationsForFilters(
      candidatePool,
      effectiveFilters,
      excludeIds,
      3,
    );
  }, [
    spaces,
    filteredSpaces,
    effectiveFilters,
    isSlotWindowActive,
    isWindowLoading,
    windowError,
    isSelectedSlotInPast,
    availabilityBySpaceDbId,
  ]);

  const toggleCategory = (category: DiscoveryCategoryName) => {
    updateFilters((prev) => ({
      ...prev,
      categories: prev.categories.includes(category)
        ? prev.categories.filter((item) => item !== category)
        : [...prev.categories, category],
    }));
  };

  const toggleFacility = (facilityName: string) => {
    updateFilters((prev) => ({
      ...prev,
      facilities: prev.facilities.includes(facilityName)
        ? prev.facilities.filter((item) => item !== facilityName)
        : [...prev.facilities, facilityName],
    }));
  };

  const setAvailability = (availability: AvailabilityFilter) => {
    updateFilters((prev) => ({ ...prev, availability }));
  };

  const handleClearSlotWindow = () => {
    setPreferredDuration(null);
    setSlotDateInput('');
    updateFilters((prev) => ({
      ...prev,
      slotDate: '',
      slotStartTime: '',
      slotEndTime: '',
    }));
  };

  const handleClearFilters = () => {
    clearSearchDebounce();
    setSearchInput('');
    setSlotDateInput('');
    setPreferredDuration(null);
    commitFilters(DEFAULT_SPACE_FILTERS);
  };

  const handleSlotDateChange = (nextDateValue: string) => {
    setSlotDateInput(nextDateValue);

    if (nextDateValue === '') {
      if (filters.slotDate !== '') {
        updateFilters((prev) => ({ ...prev, slotDate: '' }));
      }
      return;
    }

    if (isValidCommittedCampusDate(nextDateValue)) {
      updateFilters((prev) => ({ ...prev, slotDate: nextDateValue }));
    }
  };

  const handleSlotDateBlur = () => {
    if (slotDateInput && !isValidCommittedCampusDate(slotDateInput)) {
      setSlotDateInput(filters.slotDate);
    }
  };

  const handleSlotStartTimeChange = (nextStartTime: string) => {
    const activePreset =
      preferredDuration ??
      (isMatchedPresetDuration ? matchedDurationMinutes : null);
    const computedEnd =
      nextStartTime && activePreset !== null
        ? computeEndTimeForDuration(nextStartTime, activePreset)
        : null;

    updateFilters((prev) => ({
      ...prev,
      slotStartTime: nextStartTime,
      ...(computedEnd !== null ? { slotEndTime: computedEnd } : {}),
    }));
  };

  const handleDurationPresetChange = (rawValue: string) => {
    if (!rawValue || rawValue === 'custom') {
      setPreferredDuration(null);
      return;
    }

    const minutes = Number(rawValue);
    if (!Number.isFinite(minutes) || minutes <= 0) {
      setPreferredDuration(null);
      return;
    }

    setPreferredDuration(minutes);
    if (filters.slotStartTime) {
      const nextEnd = computeEndTimeForDuration(filters.slotStartTime, minutes);
      if (nextEnd) {
        updateFilters((prev) => ({
          ...prev,
          slotEndTime: nextEnd,
        }));
      }
    }
  };

  const handleViewDetails = (space: CampusSpace) => {
    navigate(`/spaces/${space.id}`);
  };

  const handleBookForFilteredSlot = (space: CampusSpace) => {
    if (!isSlotWindowActive) {
      navigate(`/spaces/${space.id}/book`);
      return;
    }

    navigate(`/spaces/${space.id}/book`, {
      state: getSlotPrefillLocationState({
        spaceId: space.id,
        bookingDate: effectiveFilters.slotDate,
        startTime: effectiveFilters.slotStartTime,
        endTime: effectiveFilters.slotEndTime,
      }),
    });
  };

  const canBookFilteredSlot = Boolean(
    isSlotWindowActive &&
      !isWindowLoading &&
      !windowError &&
      !isSelectedSlotInPast,
  );

  return (
    <div className="space-y-8">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            Campus Space Directory
          </span>
        }
        title="Discover Campus Spaces"
        description="Search rooms, apply live Asia/Kolkata availability filters, and jump directly into open booking slots."
        actions={
          filtersActive ? (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={handleClearFilters}
            >
              Clear All Filters
            </Button>
          ) : null
        }
      />

      {/* Search & Filter Panel */}
      <section
        aria-label="Search and filter campus spaces"
        className="space-y-6 rounded-panel border border-border bg-white p-5 shadow-card sm:p-6"
      >
        <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-6">
            <p className="mb-1.5 text-caption font-semibold text-navy">
              Search by space name, building, or code
            </p>
            <SearchBar
              value={searchInput}
              onChange={handleSearchChange}
              onSubmit={handleSearchSubmit}
              placeholder="e.g. Lecture Hall, Technology Wing, AB1-201..."
              ariaLabel="Search by space name, building, or space code"
            />
          </div>

          <div className="sm:grid sm:grid-cols-2 sm:gap-4 lg:col-span-6">
            <div>
              <label
                htmlFor="availability-filter"
                className="mb-1.5 block text-caption font-semibold text-navy"
              >
                Availability
              </label>
              <select
                id="availability-filter"
                value={filters.availability}
                onChange={(event) =>
                  setAvailability(event.target.value as AvailabilityFilter)
                }
                className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {availabilityOptions.map((status) => (
                  <option key={status} value={status}>
                    {status === 'All' ? 'All statuses' : status}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 sm:mt-0">
              <label
                htmlFor="capacity-filter"
                className="mb-1.5 block text-caption font-semibold text-navy"
              >
                Minimum Capacity
              </label>
              <select
                id="capacity-filter"
                value={filters.minCapacity}
                onChange={(event) =>
                  updateFilters((prev) => ({
                    ...prev,
                    minCapacity: Number(event.target.value),
                  }))
                }
                className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {capacityOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Building & Purpose Filters */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="building-filter"
              className="mb-1.5 block text-caption font-semibold text-navy"
            >
              Building
            </label>
            <select
              id="building-filter"
              value={filters.building}
              onChange={(event) =>
                updateFilters((prev) => ({
                  ...prev,
                  building: event.target.value,
                }))
              }
              className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">All buildings</option>
              {buildingOptions.map((buildingName) => (
                <option key={buildingName} value={buildingName}>
                  {buildingName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="purpose-filter"
              className="mb-1.5 block text-caption font-semibold text-navy"
            >
              Purpose
            </label>
            <select
              id="purpose-filter"
              value={filters.purpose}
              onChange={(event) =>
                updateFilters((prev) => ({
                  ...prev,
                  purpose: event.target.value,
                }))
              }
              className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">All purposes</option>
              {PURPOSE_OPTIONS.map((purposeOption) => (
                <option key={purposeOption} value={purposeOption}>
                  {purposeOption}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Time-Slot Availability Filter */}
        <div className="space-y-3 rounded-card border border-cyan-400/20 bg-cyan-400/[0.06] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-caption font-semibold text-navy">
              <CalendarClock
                className="h-3.5 w-3.5 text-primary"
                aria-hidden="true"
              />
              <span>Filter by Live Time Slot Availability (Asia/Kolkata)</span>
            </div>
            {(slotDateInput ||
              filters.slotDate ||
              filters.slotStartTime ||
              filters.slotEndTime ||
              preferredDuration !== null) && (
              <button
                type="button"
                onClick={handleClearSlotWindow}
                className="inline-flex items-center gap-1 text-caption font-medium text-primary hover:underline"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear Time Slot
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="slot-date-filter"
                className="mb-1 block text-[11px] font-semibold text-muted"
              >
                Date
              </label>
              <input
                id="slot-date-filter"
                type="date"
                min={todayDateStr}
                value={slotDateInput}
                onChange={(event) => handleSlotDateChange(event.target.value)}
                onBlur={handleSlotDateBlur}
                className="h-10 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label
                htmlFor="slot-start-filter"
                className="mb-1 block text-[11px] font-semibold text-muted"
              >
                Start Time (IST)
              </label>
              <input
                id="slot-start-filter"
                type="time"
                value={filters.slotStartTime}
                onChange={(event) => handleSlotStartTimeChange(event.target.value)}
                className="h-10 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div>
              <label
                htmlFor="slot-duration-filter"
                className="mb-1 block text-[11px] font-semibold text-muted"
              >
                Duration (Optional)
              </label>
              <select
                id="slot-duration-filter"
                value={selectedDurationValue}
                onChange={(event) =>
                  handleDurationPresetChange(event.target.value)
                }
                className="h-10 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="">Select duration...</option>
                {SLOT_DURATION_PRESETS.map((preset) => (
                  <option key={preset.minutes} value={String(preset.minutes)}>
                    {preset.label}
                  </option>
                ))}
                {selectedDurationValue === 'custom' && (
                  <option value="custom">Custom end time</option>
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="slot-end-filter"
                className="mb-1 block text-[11px] font-semibold text-muted"
              >
                End Time (IST)
              </label>
              <input
                id="slot-end-filter"
                type="time"
                value={filters.slotEndTime}
                onChange={(event) => {
                  setPreferredDuration(null);
                  updateFilters((prev) => ({
                    ...prev,
                    slotEndTime: event.target.value,
                  }));
                }}
                className="h-10 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>

          {hasPartialSlotInput && (
            <p className="text-caption text-muted">
              Choose a date, start time, and duration or end time to filter
              spaces by live bookings and scheduled maintenance.
            </p>
          )}

          {isSlotWindowActive && isWindowLoading && (
            <p className="text-caption font-medium text-primary" aria-live="polite">
              Checking live slot availability across campus spaces...
            </p>
          )}

          {isSlotWindowActive && !isWindowLoading && windowError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-red-200 bg-red-50 px-3 py-2 text-caption text-danger"
            >
              <span>{windowError}</span>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void refreshWindowAvailability()}
              >
                Retry Slot Check
              </Button>
            </div>
          )}

          {isSelectedSlotInPast && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-caption text-amber-900"
            >
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <span>
                The selected time slot ({effectiveFilters.slotDate} ·{' '}
                {formatCampusTimeRange(
                  effectiveFilters.slotStartTime,
                  effectiveFilters.slotEndTime,
                )}
                ) has already passed in Asia/Kolkata time. Choose a future slot
                to view open spaces.
              </span>
            </div>
          )}

          {isSlotWindowActive &&
            !isWindowLoading &&
            !windowError &&
            !isSelectedSlotInPast && (
              <p
                className="text-caption font-medium text-success"
                aria-live="polite"
              >
                Showing only spaces open on {effectiveFilters.slotDate} (
                {formatCampusTimeRange(
                  effectiveFilters.slotStartTime,
                  effectiveFilters.slotEndTime,
                )}
                ), excluding existing bookings and maintenance windows.
              </p>
            )}
        </div>

        {/* Category Filter Pills */}
        <div className="space-y-2 border-t border-border/80 pt-5">
          <div className="flex items-center gap-2 text-caption font-semibold text-navy">
            <SlidersHorizontal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Space Categories</span>
          </div>
          <div
            role="group"
            aria-label="Category filters"
            className="flex flex-wrap gap-2"
          >
            {discoveryCategories.map((category) => {
              const isSelected = filters.categories.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggleCategory(category)}
                  className={[
                    'rounded-pill border px-3 py-1.5 text-caption font-medium transition-colors ease-ui',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40',
                    isSelected
                      ? 'border-cyan-400 bg-cyan-400 text-[#04121F] font-semibold shadow-control'
                      : 'border-white/[0.1] bg-[#091020] text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-400/10 hover:text-cyan-200',
                  ].join(' ')}
                >
                  {category}
                </button>
              );
            })}
          </div>
        </div>

        {/* Facilities Checkboxes */}
        <div className="space-y-2.5 border-t border-border/80 pt-5">
          <p className="text-caption font-semibold text-navy">
            Required Facilities
          </p>
          {facilities.length > 0 ? (
            <div
              role="group"
              aria-label="Facilities filters"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
            >
              {facilities.map((facility) => {
                const checked = filters.facilities.includes(facility.name);
                return (
                  <label
                    key={facility.id}
                    className={[
                      'flex cursor-pointer items-center gap-2 rounded-control border px-3 py-2 text-caption font-medium transition-colors ease-ui',
                      checked
                        ? 'border-primary bg-blue-50/70 text-navy'
                        : 'border-border bg-surface text-slate-700 hover:border-primary/35',
                    ].join(' ')}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleFacility(facility.name)}
                      className="h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-primary"
                    />
                    <span className="truncate">{facility.name}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="text-caption text-muted">
              {isLoading
                ? 'Loading facility filters...'
                : 'No facility filters available.'}
            </p>
          )}
        </div>
      </section>

      {/* Results Area */}
      {isLoading ? (
        <LoadingState
          size="lg"
          variant="skeleton"
          message="Loading campus spaces from Supabase..."
        />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load campus spaces"
          description={loadError}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadDirectory()}
            >
              Try Again
            </Button>
          }
        />
      ) : spaces.length === 0 ? (
        <EmptyState
          icon={Building2}
          heading="No campus spaces published yet"
          description="No active spaces were returned from the database. Ensure the Phase 05D spaces migration and seed script have been applied."
          action={
            <Button
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadDirectory()}
            >
              Refresh
            </Button>
          }
        />
      ) : isSlotWindowActive && isWindowLoading ? (
        <LoadingState
          size="lg"
          variant="skeleton"
          message="Checking live availability across campus spaces..."
        />
      ) : isSlotWindowActive && windowError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to check live slot availability"
          description={windowError}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void refreshWindowAvailability()}
              >
                Retry Availability Check
              </Button>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<X className="h-3.5 w-3.5" />}
                onClick={handleClearSlotWindow}
              >
                Clear Time Slot
              </Button>
            </div>
          }
        />
      ) : isSelectedSlotInPast ? (
        <EmptyState
          icon={Clock}
          heading="Selected time slot has already passed"
          description={`The requested window (${effectiveFilters.slotDate} · ${effectiveFilters.slotStartTime} – ${effectiveFilters.slotEndTime} IST) is in the past according to Asia/Kolkata campus time. Choose a future date or time slot to view open spaces.`}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<X className="h-3.5 w-3.5" />}
              onClick={handleClearSlotWindow}
            >
              Clear Time Slot
            </Button>
          }
        />
      ) : (
        <section aria-label="Matching campus spaces" className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body text-muted" aria-live="polite">
              Showing{' '}
              <span className="font-semibold text-navy">
                {filteredSpaces.length}
              </span>{' '}
              of <span className="font-semibold text-navy">{spaces.length}</span>{' '}
              campus spaces
            </p>

            <div className="flex items-center gap-2">
              {filtersActive && (
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={handleClearFilters}
                >
                  Clear Filters
                </Button>
              )}

              <div
                role="group"
                aria-label="Results view mode"
                className="inline-flex rounded-control border border-border bg-white p-0.5 shadow-control"
              >
                <button
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => setViewMode('grid')}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors',
                    viewMode === 'grid'
                      ? 'bg-cyan-400 text-[#04121F] font-semibold'
                      : 'text-slate-400 hover:text-slate-100',
                  ].join(' ')}
                >
                  <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-pressed={viewMode === 'list'}
                  aria-label="List view"
                  className={[
                    'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors',
                    viewMode === 'list'
                      ? 'bg-cyan-400 text-[#04121F] font-semibold'
                      : 'text-slate-400 hover:text-slate-100',
                  ].join(' ')}
                >
                  <List className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">List</span>
                </button>
              </div>
            </div>
          </div>

          {filteredSpaces.length > 0 ? (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
                  : 'flex flex-col gap-3'
              }
            >
              {filteredSpaces.map((space) => (
                <SpaceCard
                  key={space.id}
                  space={space}
                  layout={viewMode}
                  onViewDetails={handleViewDetails}
                  slotStatusLabel={
                    isSlotWindowActive && !isWindowLoading && !windowError
                      ? 'Open for selected slot'
                      : undefined
                  }
                  secondaryActionLabel={
                    canBookFilteredSlot ? 'Book Slot' : undefined
                  }
                  onSecondaryAction={
                    canBookFilteredSlot ? handleBookForFilteredSlot : undefined
                  }
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={SearchX}
              heading="No matching spaces found"
              description="Try adjusting your search query, lowering the minimum capacity, or removing a facility filter."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={handleClearFilters}
                >
                  Clear All Filters
                </Button>
              }
            />
          )}

          {alternativeSpaces.length > 0 && (
            <div className="space-y-4 rounded-panel border border-blue-200/80 bg-blue-50/40 p-5 sm:p-6">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-blue-100 text-primary">
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-card-title font-semibold text-navy">
                    Recommended Available Alternatives
                  </h2>
                  <p className="text-caption text-muted">
                    {filteredSpaces.length === 0
                      ? 'No exact match was found, so here are available spaces closest to your requirements.'
                      : 'Your matching spaces are currently unavailable. Consider these available alternatives.'}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {alternativeSpaces.map((rec) => (
                  <SpaceCard
                    key={rec.space.id}
                    space={rec.space}
                    fitNote={rec.fitNote}
                    onViewDetails={handleViewDetails}
                    slotStatusLabel={
                      isSlotWindowActive && !isWindowLoading && !windowError
                        ? 'Open for selected slot'
                        : undefined
                    }
                    secondaryActionLabel={
                      canBookFilteredSlot ? 'Book Slot' : undefined
                    }
                    onSecondaryAction={
                      canBookFilteredSlot
                        ? handleBookForFilteredSlot
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
