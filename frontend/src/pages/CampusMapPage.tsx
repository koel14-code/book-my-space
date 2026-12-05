import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Compass,
  Info,
  Layers,
  MapPin,
  RefreshCw,
  RotateCcw,
  SearchX,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  SearchBar,
  StatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { CAMPUS_MAP_METADATA } from '@/data/campusMapConfig';
import { availabilityOptions, discoveryCategories } from '@/data/mockSpaces';
import { fetchAdminSpaces } from '@/services/adminSpaceService';
import { fetchSpaces } from '@/services/spaceService';
import type {
  AvailabilityFilter,
  CampusSpace,
  DiscoveryCategoryName,
} from '@/types/space';
import { isAdminRole } from '@/utils/bookingEligibility';
import {
  DEFAULT_CAMPUS_MAP_FILTERS,
  type CampusMapFilterState,
  filterCampusMapSpaces,
  groupSpacesByBuildingAndFloor,
} from '@/utils/campusMap';

const CampusLeafletMap = lazy(
  () => import('@/components/map/CampusLeafletMap'),
);

/**
 * Interactive Campus Map page (/map) powered by lazy-loaded Leaflet + React Leaflet.
 * Groups live Supabase spaces by building and floor, respecting Admin vs Student visibility.
 */
export function CampusMapPage() {
  const { user, session, profile, isLoading: isAuthLoading, isProfileLoading } =
    useAuth();
  const requestSeqRef = useRef(0);
  const isAdmin = !isProfileLoading && isAdminRole(profile?.role);

  const [spaces, setSpaces] = useState<CampusSpace[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<CampusMapFilterState>(
    DEFAULT_CAMPUS_MAP_FILTERS,
  );
  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(
    null,
  );

  const loadSpaces = useCallback(async () => {
    const seq = ++requestSeqRef.current;

    if (isAuthLoading || isProfileLoading) {
      setIsLoading(true);
      setLoadError(null);
      return;
    }

    if (!session || !user) {
      setSpaces([]);
      setLoadError('Your session is not authenticated. Please sign in again.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const records = isAdmin ? await fetchAdminSpaces() : await fetchSpaces();
      if (seq !== requestSeqRef.current) return;
      setSpaces(records);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      setSpaces([]);
      setLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load campus spaces for the interactive map.',
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [isAuthLoading, isProfileLoading, session, user, isAdmin]);

  useEffect(() => {
    void loadSpaces();
  }, [loadSpaces]);

  // Default Admins to viewing inactive spaces on toggle-enablement clarity
  useEffect(() => {
    if (isAdmin) {
      setFilters((prev) => ({ ...prev, includeInactive: true }));
    }
  }, [isAdmin]);

  const filteredSpaces = useMemo(
    () => filterCampusMapSpaces(spaces, filters, isAdmin),
    [spaces, filters, isAdmin],
  );

  const buildings = useMemo(
    () => groupSpacesByBuildingAndFloor(filteredSpaces),
    [filteredSpaces],
  );

  // Keep selected building valid whenever filters change
  useEffect(() => {
    if (buildings.length === 0) {
      setSelectedBuildingId(null);
      return;
    }

    if (
      !selectedBuildingId ||
      !buildings.some((building) => building.id === selectedBuildingId)
    ) {
      setSelectedBuildingId(buildings[0].id);
    }
  }, [buildings, selectedBuildingId]);

  const selectedBuilding = useMemo(
    () =>
      buildings.find((building) => building.id === selectedBuildingId) ??
      buildings[0] ??
      null,
    [buildings, selectedBuildingId],
  );

  const hasActiveFilters = Boolean(
    filters.query.trim() ||
      filters.category !== 'All' ||
      filters.availability !== 'All' ||
      (isAdmin && !filters.includeInactive),
  );

  const handleClearFilters = () => {
    setFilters({
      ...DEFAULT_CAMPUS_MAP_FILTERS,
      includeInactive: isAdmin,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Campus Spatial Directory
          </span>
        }
        title="Interactive Campus Map"
        description="Explore campus buildings, inspect floor-by-floor space availability, and jump directly to reservation requests."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="md"
              disabled={isLoading}
              leftIcon={
                <RefreshCw
                  className={['h-4 w-4', isLoading ? 'animate-spin' : ''].join(' ')}
                />
              }
              onClick={() => void loadSpaces()}
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
            >
              Refresh
            </Button>
            <Link to="/spaces">
              <Button variant="primary" size="md">
                Browse Full Directory
              </Button>
            </Link>
          </div>
        }
      />

      {/* RCCIIT Verified Location & Pending Building Pins Notice */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-card border border-blue-200 bg-blue-50/75 px-4 py-3 text-caption text-navy sm:text-body"
      >
        <Info
          className="mt-0.5 h-4 w-4 shrink-0 text-primary"
          aria-hidden="true"
        />
        <span>
          <strong>
            {CAMPUS_MAP_METADATA.institutionName} ({CAMPUS_MAP_METADATA.address}):
          </strong>{' '}
          {CAMPUS_MAP_METADATA.buildingVerificationNote}
        </span>
      </div>

      {/* Search & Filters */}
      <section
        aria-label="Filter campus map"
        className="space-y-4 rounded-panel border border-border bg-white p-4 shadow-card sm:p-5"
      >
        <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-5">
            <p className="mb-1.5 text-caption font-semibold text-navy">
              Search building, floor, space, or facility
            </p>
            <SearchBar
              value={filters.query}
              onChange={(query) =>
                setFilters((prev) => ({ ...prev, query }))
              }
              placeholder="e.g. Auditorium, Block A, Tech Wing, Projector..."
              ariaLabel="Search map by building, floor, space, or facility"
            />
          </div>

          <div className="sm:grid sm:grid-cols-2 sm:gap-3 lg:col-span-5">
            <div>
              <label
                htmlFor="map-category-filter"
                className="mb-1.5 block text-caption font-semibold text-navy"
              >
                Category
              </label>
              <select
                id="map-category-filter"
                value={filters.category}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    category: event.target.value as
                      | DiscoveryCategoryName
                      | 'All',
                  }))
                }
                className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="All">All Categories</option>
                {discoveryCategories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-3 sm:mt-0">
              <label
                htmlFor="map-availability-filter"
                className="mb-1.5 block text-caption font-semibold text-navy"
              >
                Availability
              </label>
              <select
                id="map-availability-filter"
                value={filters.availability}
                onChange={(event) =>
                  setFilters((prev) => ({
                    ...prev,
                    availability: event.target.value as AvailabilityFilter,
                  }))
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 lg:col-span-2 lg:justify-end">
            {hasActiveFilters && (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={handleClearFilters}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 pt-3.5 text-caption">
          <div className="flex flex-wrap items-center gap-2 text-slate-700">
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-green-200 bg-green-50/90 px-2.5 py-0.5 font-medium text-success">
              <span className="h-2 w-2 rounded-full bg-success" />
              Has available spaces
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-amber-200 bg-amber-50/90 px-2.5 py-0.5 font-medium text-amber-800">
              <span className="h-2 w-2 rounded-full bg-warning" />
              All active spaces busy / maintenance
            </span>
            {isAdmin && (
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-navy">
                <input
                  type="checkbox"
                  checked={filters.includeInactive}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      includeInactive: event.target.checked,
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-primary"
                />
                <span>Show inactive spaces</span>
              </label>
            )}
          </div>

          <p className="text-muted">
            Showing{' '}
            <span className="font-semibold text-navy">
              {filteredSpaces.length}
            </span>{' '}
            space(s) across{' '}
            <span className="font-semibold text-navy">{buildings.length}</span>{' '}
            building(s)
          </p>
        </div>
      </section>

      {isLoading ? (
        <LoadingState
          size="lg"
          message="Loading live campus buildings and spaces..."
        />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load campus map"
          description={loadError}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadSpaces()}
            >
              Try Again
            </Button>
          }
        />
      ) : buildings.length === 0 ? (
        <EmptyState
          icon={SearchX}
          heading="No matching campus buildings or spaces"
          description="Try clearing your search term, category, or availability filter to view campus buildings."
          action={
            hasActiveFilters ? (
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={handleClearFilters}
              >
                Clear All Filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Interactive Map Canvas + Quick Building Selector */}
          <div className="space-y-4 lg:col-span-7">
            <Suspense
              fallback={
                <div className="flex h-[360px] items-center justify-center rounded-panel border border-border bg-white shadow-card sm:h-[460px] lg:h-[540px]">
                  <LoadingState
                    size="md"
                    message="Loading interactive Leaflet map..."
                  />
                </div>
              }
            >
              <CampusLeafletMap
                buildings={buildings}
                selectedBuildingId={selectedBuilding?.id ?? null}
                onSelectBuilding={setSelectedBuildingId}
              />
            </Suspense>

            {/* Accessible Keyboard & Mobile Building Strip */}
            <div className="rounded-panel border border-border bg-white p-4 shadow-card">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                  Campus Building Directory ({buildings.length})
                </p>
                <span className="text-[11px] font-medium text-amber-700">
                  Individual building pins pending verification
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {buildings.map((building) => {
                  const selected = building.id === selectedBuilding?.id;
                  return (
                    <button
                      key={building.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSelectedBuildingId(building.id)}
                      className={[
                        'inline-flex items-center gap-2 rounded-pill border px-3 py-1.5 text-caption font-medium transition-colors',
                        selected
                          ? 'border-cyan-400 bg-cyan-400 text-[#04121F] font-semibold shadow-control'
                          : 'border-white/[0.1] bg-[#091020] text-slate-200 hover:border-cyan-400/40 hover:bg-cyan-400/10 hover:text-cyan-200',
                      ].join(' ')}
                    >
                      <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{building.buildingName}</span>
                      <span
                        className={[
                          'rounded-pill px-1.5 py-0.5 text-[10px] font-bold',
                          selected
                            ? 'bg-[#04121F]/15 text-[#04121F]'
                            : 'bg-[#0D1526] text-cyan-300 ring-1 ring-white/[0.1]',
                        ].join(' ')}
                      >
                        {building.availableSpaces}/{building.totalSpaces}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Selected Building & Floor-Grouped Spaces Drawer */}
          <aside className="space-y-4 rounded-panel border border-border bg-white p-5 shadow-card lg:col-span-5">
            {selectedBuilding ? (
              <>
                <div className="space-y-2 border-b border-border pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={[
                        'inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-[11px] font-semibold',
                        selectedBuilding.hasVerifiedPin
                          ? 'border-blue-200 bg-blue-50 text-primary'
                          : 'border-amber-200 bg-amber-50 text-amber-800',
                      ].join(' ')}
                    >
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {selectedBuilding.pinStatusLabel}
                    </span>
                    <span className="text-caption font-medium text-muted">
                      {selectedBuilding.floors.length} floor(s) ·{' '}
                      {selectedBuilding.totalSpaces} space(s)
                    </span>
                  </div>

                  <h2 className="text-section-title font-bold text-navy">
                    {selectedBuilding.buildingName}
                  </h2>
                  <p className="text-body text-muted">
                    {selectedBuilding.locationSummary}
                  </p>

                  <div className="flex flex-wrap gap-3 pt-1 text-caption">
                    <span className="inline-flex items-center gap-1 font-medium text-success">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {selectedBuilding.availableSpaces} available
                    </span>
                    {selectedBuilding.maintenanceSpaces > 0 && (
                      <span className="font-medium text-amber-700">
                        {selectedBuilding.maintenanceSpaces} maintenance
                      </span>
                    )}
                    {isAdmin && selectedBuilding.inactiveSpaces > 0 && (
                      <span className="inline-flex items-center gap-1 font-medium text-danger">
                        <XCircle className="h-3.5 w-3.5" />
                        {selectedBuilding.inactiveSpaces} inactive
                      </span>
                    )}
                  </div>
                </div>

                <div className="max-h-[34rem] space-y-5 overflow-y-auto pr-1">
                  {selectedBuilding.floors.map((floorGroup) => (
                    <section key={floorGroup.floorName} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wide text-navy">
                          <Layers
                            className="h-3.5 w-3.5 text-primary"
                            aria-hidden="true"
                          />
                          <span>{floorGroup.floorName}</span>
                        </h3>
                        <span className="text-[11px] text-muted">
                          {floorGroup.spaces.length} space(s)
                        </span>
                      </div>

                      <div className="space-y-3">
                        {floorGroup.spaces.map((space) => {
                          const isInactive = space.isActive === false;

                          return (
                            <article
                              key={space.dbId ?? space.id}
                              className={[
                                'space-y-3 rounded-card border p-4 transition-colors',
                                isInactive
                                  ? 'border-red-200 bg-red-50/35'
                                  : 'border-border bg-surface hover:border-primary/40',
                              ].join(' ')}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-caption font-semibold text-primary">
                                      {space.code}
                                    </span>
                                    <span className="text-caption text-muted">
                                      ·
                                    </span>
                                    <span className="text-caption text-muted">
                                      {space.category}
                                    </span>
                                  </div>
                                  <h4 className="mt-0.5 text-body font-semibold text-navy">
                                    {space.name}
                                  </h4>
                                </div>

                                <div className="flex flex-col items-end gap-1">
                                  <StatusBadge status={space.status} size="sm" />
                                  {isInactive && (
                                    <span className="rounded-pill border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-danger">
                                      Inactive
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-slate-600">
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3.5 w-3.5 text-primary" />
                                  {space.capacity} seats
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                                  {space.bookingType ?? 'Direct'}
                                </span>
                              </div>

                              {space.facilities.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {space.facilities.slice(0, 3).map((item) => (
                                    <span
                                      key={item}
                                      className="rounded-pill border border-border bg-white px-2 py-0.5 text-[11px] text-slate-700"
                                    >
                                      {item}
                                    </span>
                                  ))}
                                  {space.facilities.length > 3 && (
                                    <span className="rounded-pill border border-border bg-white px-2 py-0.5 text-[11px] text-muted">
                                      +{space.facilities.length - 3} more
                                    </span>
                                  )}
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                {isInactive ? (
                                  <Link to="/admin/spaces">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      rightIcon={
                                        <ArrowRight className="h-3.5 w-3.5" />
                                      }
                                    >
                                      Manage in Admin
                                    </Button>
                                  </Link>
                                ) : (
                                  <>
                                    <Link to={`/spaces/${space.id}`}>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        rightIcon={
                                          <ArrowRight className="h-3.5 w-3.5" />
                                        }
                                      >
                                        View Details
                                      </Button>
                                    </Link>
                                    <Link to={`/spaces/${space.id}/book`}>
                                      <Button
                                        variant="primary"
                                        size="sm"
                                        leftIcon={
                                          <CalendarPlus className="h-3.5 w-3.5" />
                                        }
                                      >
                                        Book Now
                                      </Button>
                                    </Link>
                                  </>
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}

export default CampusMapPage;
