import {
  AlertCircle,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Layers,
  RefreshCw,
  RotateCcw,
  SearchX,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookingCard, CancelBookingDialog } from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  SearchBar,
  StatCard,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  getBookingViewerKey,
  usePermissionLetterViewer,
} from '@/hooks/usePermissionLetterViewer';
import {
  BookingServiceError,
  cancelBooking,
  fetchMyBookings,
} from '@/services/bookingService';
import type { BookingRecord, BookingStatusFilter } from '@/types/booking';
import {
  formatCampusDate,
  getCampusDateString,
} from '@/utils/bookingAvailability';
import {
  DEFAULT_MY_BOOKINGS_FILTERS,
  filterMyBookings,
  hasActiveBookingFilters,
  isDateRangeInverted,
} from '@/utils/bookingFilters';
import type { MyBookingsFilters } from '@/utils/bookingFilters';

const STATUS_FILTER_OPTIONS: { value: BookingStatusFilter; label: string }[] = [
  { value: 'All', label: 'All Bookings' },
  { value: 'Confirmed', label: 'Confirmed' },
  { value: 'Pending Approval', label: 'Pending Approval' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Cancelled', label: 'Cancelled' },
];

interface NotificationState {
  type: 'success' | 'error';
  message: string;
}

/**
 * My Bookings management dashboard backed by authenticated Supabase reads and
 * the hardened `cancel_booking` RPC.
 */
export function BookingsPage() {
  const { user, session, profile, isLoading: isAuthLoading } = useAuth();
  const requestIdRef = useRef(0);
  const cancellingRef = useRef(false);

  const {
    loadingBookingKey,
    attachmentError,
    activeLink,
    openAttachment,
    clearAttachmentFeedback,
  } = usePermissionLetterViewer({
    userId: user?.id,
    role: profile?.role,
  });

  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filters, setFilters] = useState<MyBookingsFilters>(
    DEFAULT_MY_BOOKINGS_FILTERS,
  );
  const [bookingToCancel, setBookingToCancel] = useState<BookingRecord | null>(
    null,
  );
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notification, setNotification] = useState<NotificationState | null>(
    null,
  );

  const loadBookings = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (isAuthLoading) {
      setIsLoading(true);
      setLoadError(null);
      return;
    }

    if (!session || !user) {
      setBookings([]);
      setLoadError('Your session is not authenticated. Please sign in again.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const records = await fetchMyBookings(user.id);
      if (currentRequestId !== requestIdRef.current) return;
      setBookings(records);
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;
      setBookings([]);
      setLoadError(
        error instanceof BookingServiceError
          ? error.message
          : 'Unable to load your bookings from Supabase. Please try again.',
      );
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [user, session, isAuthLoading]);

  useEffect(() => {
    clearAttachmentFeedback();
    void loadBookings();
  }, [loadBookings, clearAttachmentFeedback]);

  const counts = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === 'Confirmed').length;
    const pendingApproval = bookings.filter(
      (b) => b.status === 'Pending Approval',
    ).length;
    const rejected = bookings.filter((b) => b.status === 'Rejected').length;
    const cancelled = bookings.filter((b) => b.status === 'Cancelled').length;

    return {
      All: bookings.length,
      Confirmed: confirmed,
      'Pending Approval': pendingApproval,
      Rejected: rejected,
      Cancelled: cancelled,
    };
  }, [bookings]);

  const filteredBookings = useMemo(
    () => filterMyBookings(bookings, filters),
    [bookings, filters],
  );

  const filtersActive = hasActiveBookingFilters(filters);
  const hasInvertedDateRange = isDateRangeInverted(
    filters.dateFrom,
    filters.dateTo,
  );
  const todayIstDate = getCampusDateString();

  const handleClearFilters = () => {
    setFilters(DEFAULT_MY_BOOKINGS_FILTERS);
  };

  const handleRequestCancel = (target: BookingRecord) => {
    setCancelError(null);
    setBookingToCancel(target);
  };

  const handleConfirmCancellation = async (target: BookingRecord) => {
    if (cancellingRef.current) return;

    if (!target.dbId) {
      setCancelError('Booking database identifier is missing.');
      return;
    }

    cancellingRef.current = true;
    setIsCancelling(true);
    setCancelError(null);

    try {
      const updated = await cancelBooking(target.dbId);
      setBookingToCancel(null);
      await loadBookings();
      setNotification({
        type: 'success',
        message: `Booking ${updated.referenceCode ?? updated.id} (${updated.spaceName}) has been cancelled.`,
      });
    } catch (error) {
      const message =
        error instanceof BookingServiceError
          ? error.message
          : 'Unable to cancel this booking right now. Please try again.';
      setCancelError(message);
    } finally {
      cancellingRef.current = false;
      setIsCancelling(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
            Booking Management
          </span>
        }
        title="My Bookings & Approvals"
        description="Monitor reservation statuses, review full booking details, and manage upcoming campus space requests."
        actions={
          <Link to="/spaces">
            <Button
              variant="primary"
              size="md"
              leftIcon={<CalendarPlus className="h-4 w-4" />}
            >
              Request a Space
            </Button>
          </Link>
        }
      />

      {notification && (
        <div
          role={notification.type === 'error' ? 'alert' : 'status'}
          className={[
            'flex flex-wrap items-center justify-between gap-3 rounded-card border px-4 py-3 text-body',
            notification.type === 'success'
              ? 'border-green-200 bg-green-50 text-navy'
              : 'border-red-200 bg-red-50 text-danger',
          ].join(' ')}
        >
          <div className="flex items-center gap-2.5">
            {notification.type === 'success' ? (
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
            <span>{notification.message}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setNotification(null)}
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Summary Statistics */}
      <section
        aria-label="Booking summary statistics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          label="Total Bookings"
          value={counts.All}
          icon={Layers}
          tone="navy"
        />
        <StatCard
          label="Confirmed"
          value={counts.Confirmed}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="Pending Approval"
          value={counts['Pending Approval']}
          icon={Clock3}
          tone="warning"
        />
        <StatCard
          label="Cancelled"
          value={counts.Cancelled}
          icon={XCircle}
          tone="neutral"
        />
      </section>

      {isLoading ? (
        <LoadingState
          size="lg"
          variant="skeleton"
          message="Loading your bookings from Supabase..."
        />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load your bookings"
          description={loadError}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadBookings()}
            >
              Try Again
            </Button>
          }
        />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={CalendarCheck2}
          heading="No booking requests yet"
          description="Discover an available campus space and submit a reservation request to manage it from this dashboard."
          action={
            <Link to="/spaces">
              <Button variant="primary" size="sm">
                Discover Campus Spaces
              </Button>
            </Link>
          }
        />
      ) : (
        <section aria-label="Booking records" className="space-y-5">
          {/* Search, Date & Status Filter Panel */}
          <div className="space-y-4 rounded-panel border border-border bg-white p-4 shadow-card sm:p-5">
            <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-5">
                <p className="mb-1.5 text-caption font-semibold text-navy">
                  Search by space name or booking ID
                </p>
                <SearchBar
                  value={filters.query}
                  onChange={(query) =>
                    setFilters((prev) => ({ ...prev, query }))
                  }
                  placeholder="e.g. Auditorium, Robotics Lab, BMS-20261204..."
                  ariaLabel="Search bookings by space name or booking ID"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
                <div>
                  <label
                    htmlFor="bookings-date-from"
                    className="mb-1.5 flex items-center gap-1.5 text-caption font-semibold text-navy"
                  >
                    <Calendar
                      className="h-3.5 w-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>From Date (IST)</span>
                  </label>
                  <input
                    id="bookings-date-from"
                    type="date"
                    value={filters.dateFrom}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        dateFrom: event.target.value,
                      }))
                    }
                    className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bookings-date-to"
                    className="mb-1.5 flex items-center gap-1.5 text-caption font-semibold text-navy"
                  >
                    <Calendar
                      className="h-3.5 w-3.5 text-primary"
                      aria-hidden="true"
                    />
                    <span>To Date (IST)</span>
                  </label>
                  <input
                    id="bookings-date-to"
                    type="date"
                    value={filters.dateTo}
                    onChange={(event) =>
                      setFilters((prev) => ({
                        ...prev,
                        dateTo: event.target.value,
                      }))
                    }
                    className="h-11 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 lg:col-span-2 lg:justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      dateFrom: todayIstDate,
                      dateTo: todayIstDate,
                    }))
                  }
                  title={`Filter bookings for ${formatCampusDate(todayIstDate)} (IST)`}
                >
                  Today (IST)
                </Button>
                {filtersActive && (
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

            {hasInvertedDateRange && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-caption font-medium text-amber-900"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <span>
                  From Date ({formatCampusDate(filters.dateFrom)}) cannot be after To
                  Date ({formatCampusDate(filters.dateTo)}).
                </span>
              </p>
            )}

            <div className="flex flex-col gap-3 border-t border-border/80 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div
                role="group"
                aria-label="Filter bookings by status"
                className="flex flex-wrap gap-2"
              >
                {STATUS_FILTER_OPTIONS.map(({ value, label }) => {
                  const active = filters.status === value;
                  const count = counts[value];

                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, status: value }))
                      }
                      className={[
                        'inline-flex items-center gap-2 rounded-pill border px-3.5 py-1.5 text-caption font-medium transition-colors ease-ui',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                        active
                          ? 'border-cyan-400 bg-cyan-400 text-[#04121F] font-semibold shadow-control'
                          : 'border-white/[0.1] bg-[#091020] text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-400/10 hover:text-cyan-200',
                      ].join(' ')}
                    >
                      <span>{label}</span>
                      <span
                        className={[
                          'rounded-pill px-1.5 py-0.5 text-[11px] font-semibold',
                          active
                            ? 'bg-[#04121F]/15 text-[#04121F]'
                            : 'bg-[#0D1526] text-slate-200 ring-1 ring-white/[0.1]',
                        ].join(' ')}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="shrink-0 text-caption text-muted">
                Showing{' '}
                <span className="font-semibold text-navy">
                  {filteredBookings.length}
                </span>{' '}
                of <span className="font-semibold text-navy">{bookings.length}</span>
              </p>
            </div>
          </div>

          {/* Filtered Results */}
          {filteredBookings.length > 0 ? (
            <div className="grid gap-4">
              {filteredBookings.map((booking) => {
                const bookingKey = getBookingViewerKey(booking);
                return (
                  <BookingCard
                    key={bookingKey}
                    booking={booking}
                    onRequestCancel={handleRequestCancel}
                    onViewAttachment={(target) => void openAttachment(target)}
                    isViewingAttachment={loadingBookingKey === bookingKey}
                    attachmentError={
                      attachmentError?.bookingKey === bookingKey
                        ? attachmentError.message
                        : null
                    }
                    activeAttachmentLink={
                      activeLink?.bookingKey === bookingKey ? activeLink : null
                    }
                  />
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={SearchX}
              heading={
                hasInvertedDateRange
                  ? 'Invalid booking date range'
                  : 'No bookings match your filters'
              }
              description={
                hasInvertedDateRange
                  ? 'Adjust your From Date and To Date so the start date is on or before the end date.'
                  : 'Try clearing your search query, status selection, or IST date range to view your reservations.'
              }
              action={
                filtersActive ? (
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
          )}
        </section>
      )}

      <CancelBookingDialog
        booking={bookingToCancel}
        isSubmitting={isCancelling}
        error={cancelError}
        onClose={() => {
          if (!isCancelling) {
            setBookingToCancel(null);
            setCancelError(null);
          }
        }}
        onConfirm={handleConfirmCancellation}
      />
    </div>
  );
}
