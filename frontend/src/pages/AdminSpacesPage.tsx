import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Edit3,
  Eye,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  SearchX,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AdminSpaceDetailModal,
  AdminSpaceFormModal,
} from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  SearchBar,
  StatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { discoveryCategories } from '@/data/mockSpaces';
import {
  AdminSpaceServiceError,
  fetchAdminDashboardSummary,
  fetchAdminSpaces,
  setAdminSpaceActive,
} from '@/services/adminSpaceService';
import { fetchFacilities } from '@/services/spaceService';
import type {
  AdminSpaceActivationFilter,
  AdminSpaceCategoryFilter,
  AdminSpaceFilterState,
  AdminSpaceRecord,
  AdminSpaceUtilizationRow,
} from '@/types/adminSpace';
import type { FacilityRecord } from '@/types/space';
import {
  DEFAULT_ADMIN_SPACE_FILTERS,
  filterAdminSpaces,
} from '@/utils/adminSpaceValidation';
import { isAdminRole } from '@/utils/bookingEligibility';

interface FeedbackBanner {
  type: 'success' | 'error';
  message: string;
}

/**
 * Central Administrator Space Management Workspace (/admin/spaces).
 * Supports viewing active & inactive spaces, searching/filtering, adding,
 * editing, managing facilities, and safe soft-deactivation.
 */
export function AdminSpacesPage() {
  const { user, session, profile, isLoading: isAuthLoading, isProfileLoading } =
    useAuth();
  const requestSeqRef = useRef(0);
  const togglingRef = useRef(false);

  const isAdmin = isAdminRole(profile?.role);

  const [spaces, setSpaces] = useState<AdminSpaceRecord[]>([]);
  const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
  const [utilizationBySpaceId, setUtilizationBySpaceId] = useState<
    Record<string, AdminSpaceUtilizationRow>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filters, setFilters] = useState<AdminSpaceFilterState>(
    DEFAULT_ADMIN_SPACE_FILTERS,
  );
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [spaceToEdit, setSpaceToEdit] = useState<AdminSpaceRecord | null>(null);
  const [detailSpace, setDetailSpace] = useState<AdminSpaceRecord | null>(null);
  const [activationTarget, setActivationTarget] =
    useState<AdminSpaceRecord | null>(null);
  const [isTogglingActivation, setIsTogglingActivation] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const seq = ++requestSeqRef.current;

    if (isAuthLoading || isProfileLoading) {
      setIsLoading(true);
      setLoadError(null);
      return;
    }

    if (!session || !user || !isAdmin) {
      setSpaces([]);
      setFacilities([]);
      setUtilizationBySpaceId({});
      setLoadError(
        'Only the designated Central Administrator can manage campus spaces.',
      );
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const [spacesData, facilitiesData, summaryData] = await Promise.all([
        fetchAdminSpaces(),
        fetchFacilities(),
        fetchAdminDashboardSummary().catch(() => null),
      ]);

      if (seq !== requestSeqRef.current) return;

      setSpaces(spacesData);
      setFacilities(facilitiesData);

      const utilMap: Record<string, AdminSpaceUtilizationRow> = {};
      if (summaryData) {
        for (const row of summaryData.spaceUtilization) {
          utilMap[row.spaceId] = row;
        }
      }
      setUtilizationBySpaceId(utilMap);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      setSpaces([]);
      setLoadError(
        error instanceof AdminSpaceServiceError
          ? error.message
          : 'Unable to load space inventory from Supabase.',
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [isAuthLoading, isProfileLoading, session, user, isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    const active = spaces.filter((item) => item.isActive).length;
    const inactive = spaces.length - active;
    return {
      All: spaces.length,
      Active: active,
      Inactive: inactive,
    };
  }, [spaces]);

  const filteredSpaces = useMemo(
    () => filterAdminSpaces(spaces, filters),
    [spaces, filters],
  );

  const hasActiveFilters = Boolean(
    filters.query.trim() ||
      filters.category !== 'All' ||
      filters.activation !== 'All',
  );

  const handleOpenCreate = () => {
    setSpaceToEdit(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (space: AdminSpaceRecord) => {
    setDetailSpace(null);
    setSpaceToEdit(space);
    setFormOpen(true);
  };

  const handleSpaceSaved = (
    saved: AdminSpaceRecord,
    mode: 'create' | 'edit',
  ) => {
    setFormOpen(false);
    setSpaceToEdit(null);
    setFeedback({
      type: 'success',
      message:
        mode === 'create'
          ? `Space "${saved.name}" (${saved.code}) was created successfully.`
          : `Space "${saved.name}" (${saved.code}) was updated cleanly.`,
    });
    void loadData();
  };

  const handleFacilityCreated = (created: FacilityRecord) => {
    setFacilities((prev) =>
      [...prev.filter((item) => item.id !== created.id), created].sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
  };

  const handleRequestToggleActivation = (space: AdminSpaceRecord) => {
    setActivationError(null);
    setActivationTarget(space);
  };

  const handleConfirmToggleActivation = async () => {
    if (togglingRef.current || !activationTarget) return;

    togglingRef.current = true;
    setIsTogglingActivation(true);
    setActivationError(null);

    const nextActive = !activationTarget.isActive;
    try {
      const updated = await setAdminSpaceActive(
        activationTarget.dbId,
        nextActive,
      );
      setActivationTarget(null);
      if (detailSpace?.dbId === updated.dbId) {
        setDetailSpace(updated);
      }
      setFeedback({
        type: 'success',
        message: nextActive
          ? `Space "${updated.name}" (${updated.code}) is now Active and visible for booking.`
          : `Space "${updated.name}" (${updated.code}) was marked Inactive. Existing bookings and history remain preserved.`,
      });
      await loadData();
    } catch (error) {
      setActivationError(
        error instanceof AdminSpaceServiceError
          ? error.message
          : 'Unable to update space activation status.',
      );
    } finally {
      togglingRef.current = false;
      setIsTogglingActivation(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            Admin Space Management
          </span>
        }
        title="Campus Space Directory Admin"
        description="Add new spaces, edit capacities and policies, manage facility tags, or deactivate spaces without disturbing booking history."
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
              onClick={() => void loadData()}
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
            >
              Refresh
            </Button>
            <Link to="/admin">
              <Button
                variant="outline"
                size="md"
                leftIcon={<BarChart3 className="h-4 w-4" />}
                className="border-white/30 bg-white/10 text-white hover:bg-white/20"
              >
                Admin Dashboard
              </Button>
            </Link>
            <Button
              variant="primary"
              size="md"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={handleOpenCreate}
            >
              Add New Space
            </Button>
          </div>
        }
      />

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={[
            'flex flex-wrap items-center justify-between gap-3 rounded-card border px-4 py-3 text-body',
            feedback.type === 'success'
              ? 'border-green-200 bg-green-50 text-navy'
              : 'border-red-200 bg-red-50 text-danger',
          ].join(' ')}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-success"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-danger"
                aria-hidden="true"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setFeedback(null)}
          >
            Dismiss
          </Button>
        </div>
      )}

      {isLoading ? (
        <LoadingState
          size="lg"
          variant="skeleton"
          message="Loading active and inactive campus spaces..."
        />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load spaces"
          description={loadError}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadData()}
            >
              Retry
            </Button>
          }
        />
      ) : (
        <section aria-label="Space management directory" className="space-y-5">
          {/* Search & Filters */}
          <div className="space-y-4 rounded-panel border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-6">
                <p className="mb-1.5 text-caption font-semibold text-navy">
                  Search by space name, code, or building
                </p>
                <SearchBar
                  value={filters.query}
                  onChange={(query) =>
                    setFilters((prev) => ({ ...prev, query }))
                  }
                  placeholder="e.g. Auditorium, AB1-201, Technology Wing..."
                  ariaLabel="Search spaces by name, code, or building"
                />
              </div>

              <div className="lg:col-span-4">
                <label
                  htmlFor="admin-category-filter"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Category
                </label>
                <select
                  id="admin-category-filter"
                  value={filters.category}
                  onChange={(event) =>
                    setFilters((prev) => ({
                      ...prev,
                      category: event.target.value as AdminSpaceCategoryFilter,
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

              <div className="flex items-center lg:col-span-2 lg:justify-end">
                {hasActiveFilters && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                    onClick={() => setFilters(DEFAULT_ADMIN_SPACE_FILTERS)}
                  >
                    Clear Filters
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 border-t border-border/80 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="group"
                aria-label="Filter spaces by activation status"
                className="flex flex-wrap gap-2"
              >
                {(['All', 'Active', 'Inactive'] as AdminSpaceActivationFilter[]).map(
                  (status) => {
                    const active = filters.activation === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setFilters((prev) => ({ ...prev, activation: status }))
                        }
                        className={[
                          'inline-flex items-center gap-2 rounded-pill border px-3.5 py-1.5 text-caption font-medium transition-colors',
                          active
                            ? 'border-cyan-400 bg-cyan-400 text-[#04121F] font-semibold shadow-control'
                            : 'border-white/[0.1] bg-[#091020] text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-400/10 hover:text-cyan-200',
                        ].join(' ')}
                      >
                        <span>{status}</span>
                        <span
                          className={[
                            'rounded-pill px-1.5 py-0.5 text-[11px] font-semibold',
                            active
                              ? 'bg-[#04121F]/15 text-[#04121F]'
                              : 'bg-[#0D1526] text-slate-200 ring-1 ring-white/[0.1]',
                          ].join(' ')}
                        >
                          {counts[status]}
                        </span>
                      </button>
                    );
                  },
                )}
              </div>

              <p className="text-caption text-muted">
                Showing{' '}
                <span className="font-semibold text-navy">
                  {filteredSpaces.length}
                </span>{' '}
                of <span className="font-semibold text-navy">{spaces.length}</span>{' '}
                spaces
              </p>
            </div>
          </div>

          {spaces.length === 0 ? (
            <EmptyState
              icon={Building2}
              heading="No spaces in directory"
              description="Add your first campus space so students and faculty can discover and book it."
              action={
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={handleOpenCreate}
                >
                  Add New Space
                </Button>
              }
            />
          ) : filteredSpaces.length === 0 ? (
            <EmptyState
              icon={SearchX}
              heading="No spaces match your filters"
              description="Try clearing your search term, category selection, or activation status filter."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                  onClick={() => setFilters(DEFAULT_ADMIN_SPACE_FILTERS)}
                >
                  Clear All Filters
                </Button>
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto rounded-panel border border-border bg-white shadow-card lg:block">
                <table className="w-full border-collapse text-left text-body">
                  <thead>
                    <tr className="border-b border-border bg-surface text-caption font-semibold uppercase tracking-wide text-muted">
                      <th className="px-5 py-3.5">Space</th>
                      <th className="px-4 py-3.5">Category &amp; Policy</th>
                      <th className="px-4 py-3.5">Capacity &amp; Facilities</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredSpaces.map((space) => (
                      <tr
                        key={space.dbId}
                        className={[
                          'transition-colors hover:bg-surface/65',
                          !space.isActive ? 'bg-red-50/20' : '',
                        ].join(' ')}
                      >
                        <td className="px-5 py-4 align-top">
                          <p className="font-semibold text-navy">{space.name}</p>
                          <p className="mt-0.5 text-caption text-muted">
                            <span className="font-mono font-semibold text-primary">
                              {space.code}
                            </span>{' '}
                            · {space.building} · {space.floor}
                          </p>
                        </td>

                        <td className="px-4 py-4 align-top text-caption">
                          <p className="font-semibold text-navy">
                            {space.category}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-muted">
                            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                            <span>
                              {space.bookingType}
                              {space.responsibleAuthority
                                ? ` · ${space.responsibleAuthority}`
                                : ''}
                            </span>
                          </p>
                        </td>

                        <td className="px-4 py-4 align-top text-caption">
                          <p className="font-semibold text-navy">
                            {space.capacity} seats
                          </p>
                          <p className="mt-0.5 max-w-xs truncate text-muted">
                            {space.facilityNames.length > 0
                              ? space.facilityNames.join(', ')
                              : 'No facilities assigned'}
                          </p>
                        </td>

                        <td className="px-4 py-4 align-top">
                          <div className="flex flex-col items-start gap-1.5">
                            <StatusBadge status={space.status} size="sm" />
                            <span
                              className={[
                                'inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-[11px] font-semibold',
                                space.isActive
                                  ? 'border-green-200 bg-green-50 text-success'
                                  : 'border-red-200 bg-red-50 text-danger',
                              ].join(' ')}
                            >
                              {space.isActive ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {space.isActive ? 'Active' : 'Inactive'}
                            </span>
                          </div>
                        </td>

                        <td className="px-5 py-4 text-right align-top">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              leftIcon={<Eye className="h-3.5 w-3.5" />}
                              onClick={() => setDetailSpace(space)}
                            >
                              Details
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                              onClick={() => handleOpenEdit(space)}
                            >
                              Edit
                            </Button>
                            <Button
                              variant={space.isActive ? 'danger' : 'secondary'}
                              size="sm"
                              leftIcon={<Power className="h-3.5 w-3.5" />}
                              onClick={() => handleRequestToggleActivation(space)}
                            >
                              {space.isActive ? 'Deactivate' : 'Activate'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Cards */}
              <div className="grid gap-4 lg:hidden">
                {filteredSpaces.map((space) => (
                  <article
                    key={space.dbId}
                    className="space-y-4 rounded-card border border-border bg-white p-5 shadow-card"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-caption font-semibold text-primary">
                          {space.code}
                        </p>
                        <h2 className="text-card-title font-semibold text-navy">
                          {space.name}
                        </h2>
                        <p className="text-caption text-muted">
                          {space.building} · {space.floor}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <StatusBadge status={space.status} size="sm" />
                        <span
                          className={[
                            'inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-[11px] font-semibold',
                            space.isActive
                              ? 'border-green-200 bg-green-50 text-success'
                              : 'border-red-200 bg-red-50 text-danger',
                          ].join(' ')}
                        >
                          {space.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 rounded-control border border-border bg-surface p-3 text-caption">
                      <div>
                        <p className="text-muted">Category</p>
                        <p className="font-semibold text-navy">{space.category}</p>
                      </div>
                      <div>
                        <p className="text-muted">Capacity</p>
                        <p className="font-semibold text-navy">
                          {space.capacity} seats
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-border/80 pt-3">
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Eye className="h-3.5 w-3.5" />}
                        onClick={() => setDetailSpace(space)}
                      >
                        Details
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                        onClick={() => handleOpenEdit(space)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant={space.isActive ? 'danger' : 'secondary'}
                        size="sm"
                        leftIcon={<Power className="h-3.5 w-3.5" />}
                        onClick={() => handleRequestToggleActivation(space)}
                      >
                        {space.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      <AdminSpaceFormModal
        isOpen={formOpen}
        spaceToEdit={spaceToEdit}
        facilities={facilities}
        onClose={() => {
          setFormOpen(false);
          setSpaceToEdit(null);
        }}
        onFacilityCreated={handleFacilityCreated}
        onSaved={handleSpaceSaved}
      />

      <AdminSpaceDetailModal
        space={detailSpace}
        utilization={
          detailSpace ? utilizationBySpaceId[detailSpace.dbId] : undefined
        }
        isUpdatingActivation={isTogglingActivation}
        onClose={() => setDetailSpace(null)}
        onEdit={handleOpenEdit}
        onRequestToggleActivation={handleRequestToggleActivation}
      />

      {/* Safe Activation / Deactivation Confirmation Dialog */}
      {activationTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="activation-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/80 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!isTogglingActivation) setActivationTarget(null);
          }}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-panel border border-border bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span
                className={[
                  'flex h-10 w-10 shrink-0 items-center justify-center rounded-control ring-1',
                  activationTarget.isActive
                    ? 'bg-amber-50 text-warning ring-amber-200'
                    : 'bg-green-50 text-success ring-green-200',
                ].join(' ')}
              >
                {activationTarget.isActive ? (
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Power className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div className="space-y-1">
                <h2
                  id="activation-dialog-title"
                  className="text-lg font-semibold text-navy"
                >
                  {activationTarget.isActive
                    ? `Deactivate ${activationTarget.code}?`
                    : `Activate ${activationTarget.code}?`}
                </h2>
                <p className="text-body text-muted">
                  {activationTarget.isActive
                    ? `Deactivating "${activationTarget.name}" hides it from student discovery and blocks new reservation requests. Existing bookings and approval history remain completely preserved.`
                    : `Activating "${activationTarget.name}" restores it to campus space discovery for new reservations.`}
                </p>
              </div>
            </div>

            {activationTarget.isActive &&
              (utilizationBySpaceId[activationTarget.dbId]
                ?.upcomingActiveBookings ?? 0) > 0 && (
                <div className="rounded-control border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-caption font-medium text-amber-900">
                  Note: This space currently has{' '}
                  <strong>
                    {
                      utilizationBySpaceId[activationTarget.dbId]
                        .upcomingActiveBookings
                    }
                  </strong>{' '}
                  upcoming active booking(s). Deactivating will not cancel or alter
                  existing reservations.
                </div>
              )}

            {activationError && (
              <p
                role="alert"
                className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-caption font-medium text-danger"
              >
                {activationError}
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={isTogglingActivation}
                onClick={() => setActivationTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant={activationTarget.isActive ? 'danger' : 'primary'}
                size="sm"
                isLoading={isTogglingActivation}
                onClick={() => void handleConfirmToggleActivation()}
              >
                {activationTarget.isActive
                  ? 'Confirm Deactivation'
                  : 'Confirm Activation'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
