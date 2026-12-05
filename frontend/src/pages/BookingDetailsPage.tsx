import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  History,
  Info,
  Layers,
  RefreshCw,
  SearchX,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CancelBookingDialog,
  PermissionLetterViewRow,
} from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  getBookingViewerKey,
  usePermissionLetterViewer,
} from '@/hooks/usePermissionLetterViewer';
import {
  BookingServiceError,
  cancelBooking,
  fetchBookingById,
} from '@/services/bookingService';
import type { BookingRecord } from '@/types/booking';
import {
  formatCampusDate,
  formatCampusDateTime,
  formatCampusTimeRange,
} from '@/utils/bookingAvailability';
import { canCancelBooking } from '@/utils/bookingEligibility';
import {
  getBookAgainLocationState,
  isBookingEligibleForBookAgain,
} from '@/utils/bookingFilters';

function formatTimestamp(isoString: string): string {
  return formatCampusDateTime(isoString);
}

/**
 * Full reservation details view at /bookings/:id backed by authenticated
 * Supabase queries and the hardened `cancel_booking` RPC.
 */
export function BookingDetailsPage() {
  const { id } = useParams<{ id: string }>();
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

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadBooking = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (!id) {
      setBooking(null);
      setLoadError(null);
      setIsLoading(false);
      return;
    }

    if (isAuthLoading) {
      setIsLoading(true);
      setLoadError(null);
      return;
    }

    if (!session || !user) {
      setBooking(null);
      setLoadError('Your session is not authenticated. Please sign in again.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const record = await fetchBookingById(id, user.id);
      if (currentRequestId !== requestIdRef.current) return;
      setBooking(record);
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;
      setBooking(null);
      setLoadError(
        error instanceof BookingServiceError
          ? error.message
          : 'Unable to load booking details from Supabase.',
      );
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [id, user, session, isAuthLoading]);

  useEffect(() => {
    setDialogOpen(false);
    setCancelError(null);
    setNotification(null);
    clearAttachmentFeedback();
    void loadBooking();
  }, [loadBooking, clearAttachmentFeedback]);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <LoadingState size="lg" message="Loading booking details..." />
      </div>
    );
  }

  if (loadError) {
    return (
      <EmptyState
        icon={AlertCircle}
        heading="Unable to load booking details"
        description={loadError}
        action={
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadBooking()}
            >
              Try Again
            </Button>
            <Link to="/bookings">
              <Button
                variant="outline"
                size="sm"
                leftIcon={<ArrowLeft className="h-4 w-4" />}
              >
                Back to My Bookings
              </Button>
            </Link>
          </div>
        }
      />
    );
  }

  if (!booking) {
    return (
      <EmptyState
        icon={SearchX}
        heading="Booking record not found"
        description="The requested booking could not be found or you do not have permission to view it."
        action={
          <Link to="/bookings">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
            >
              Back to My Bookings
            </Button>
          </Link>
        }
      />
    );
  }

  const cancellation = canCancelBooking(booking);
  const canBookAgain = isBookingEligibleForBookAgain(booking);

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
      const cancelled = await cancelBooking(target.dbId);
      setDialogOpen(false);
      await loadBooking();
      setNotification({
        type: 'success',
        message: `Booking ${cancelled.referenceCode ?? cancelled.id} has been cancelled and saved to your history.`,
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
      <div className="space-y-4">
        <Link
          to="/bookings"
          className="inline-flex items-center gap-1.5 text-caption font-semibold text-primary transition-colors hover:text-primary-hover"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to My Bookings
        </Link>

        <PageHeader
          badge={
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-blue-200 bg-blue-50 px-3 py-0.5 font-mono text-caption font-semibold text-primary">
                <CalendarCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                {booking.referenceCode ?? booking.id}
              </span>
              <StatusBadge status={booking.status} size="sm" />
            </div>
          }
          title={booking.spaceName}
          description={`${booking.spaceCode} · ${booking.building} · ${booking.floor}`}
          actions={
            <>
              <Link to={`/spaces/${booking.spaceId}`}>
                <Button variant="outline" size="md">
                  View Space Details
                </Button>
              </Link>
              {canBookAgain && (
                <Link
                  to={`/spaces/${booking.spaceId}/book`}
                  state={getBookAgainLocationState(booking)}
                >
                  <Button
                    variant="secondary"
                    size="md"
                    leftIcon={<CalendarPlus className="h-4 w-4" />}
                  >
                    Book Again
                  </Button>
                </Link>
              )}
              {cancellation.allowed && (
                <Button
                  variant="danger"
                  size="md"
                  leftIcon={<XCircle className="h-4 w-4" />}
                  onClick={() => {
                    setCancelError(null);
                    setDialogOpen(true);
                  }}
                >
                  Cancel Booking
                </Button>
              )}
            </>
          }
        />
      </div>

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

      {!cancellation.allowed && cancellation.reason && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-card border border-border bg-white px-4 py-3 text-caption text-muted shadow-card"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>{cancellation.reason}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Schedule, Purpose & Notes */}
        <div className="space-y-6 lg:col-span-8">
          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-section-title font-semibold text-navy">
              Schedule &amp; Attendance
            </h2>
            <dl className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-control border border-border/80 bg-surface p-4">
                <dt className="flex items-center gap-1.5 text-caption font-medium text-muted">
                  <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Booking Date
                </dt>
                <dd className="mt-1.5 text-body font-semibold text-navy">
                  {formatCampusDate(booking.bookingDate)}
                </dd>
              </div>

              <div className="rounded-control border border-border/80 bg-surface p-4">
                <dt className="flex items-center gap-1.5 text-caption font-medium text-muted">
                  <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Time Slot (IST)
                </dt>
                <dd className="mt-1.5 text-body font-semibold text-navy">
                  {formatCampusTimeRange(booking.startTime, booking.endTime)}
                </dd>
              </div>

              <div className="rounded-control border border-border/80 bg-surface p-4">
                <dt className="flex items-center gap-1.5 text-caption font-medium text-muted">
                  <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Expected Participants
                </dt>
                <dd className="mt-1.5 text-body font-semibold text-navy">
                  {booking.participantCount} people
                </dd>
              </div>
            </dl>
          </section>

          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-section-title font-semibold text-navy">
              Purpose &amp; Additional Notes
            </h2>
            <dl className="space-y-4 text-body">
              <div className="space-y-1">
                <dt className="text-caption font-semibold uppercase tracking-wide text-muted">
                  Purpose
                </dt>
                <dd className="font-medium text-navy">{booking.purpose}</dd>
              </div>

              <div className="space-y-1 border-t border-border/70 pt-4">
                <dt className="text-caption font-semibold uppercase tracking-wide text-muted">
                  Additional Notes
                </dt>
                <dd className="text-slate-600">
                  {booking.additionalNotes
                    ? booking.additionalNotes
                    : 'No additional notes were provided.'}
                </dd>
              </div>

              {(booking.permissionLetterFileName || booking.attachment) && (
                <div className="space-y-1.5 border-t border-border/70 pt-4">
                  <dt className="text-caption font-semibold uppercase tracking-wide text-muted">
                    Attached Permission Letter
                  </dt>
                  <dd>
                    <PermissionLetterViewRow
                      booking={booking}
                      isLoading={
                        loadingBookingKey === getBookingViewerKey(booking)
                      }
                      error={
                        attachmentError?.bookingKey ===
                        getBookingViewerKey(booking)
                          ? attachmentError.message
                          : null
                      }
                      activeLink={activeLink}
                      onView={(target) => void openAttachment(target)}
                    />
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Approval History & Decision Details */}
          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="flex items-center gap-2 text-section-title font-semibold text-navy">
              <History className="h-5 w-5 text-primary" aria-hidden="true" />
              Approval History &amp; Decision Details
            </h2>

            {booking.status === 'Rejected' && booking.rejectionReason && (
              <div className="rounded-control border border-red-200 bg-red-50 px-4 py-3 text-body text-danger">
                <strong>Rejection Reason:</strong> {booking.rejectionReason}
              </div>
            )}

            {booking.approvalHistory && booking.approvalHistory.length > 0 ? (
              <ul className="relative space-y-4 pl-6 before:absolute before:top-2 before:bottom-2 before:left-2.5 before:w-0.5 before:bg-slate-200">
                {booking.approvalHistory.map((entry, idx) => (
                  <li
                    key={`${entry.decidedAt}-${idx}`}
                    className="relative rounded-control border border-border bg-surface p-4 text-body"
                  >
                    <span
                      aria-hidden="true"
                      className={[
                        'absolute top-5 -left-[22px] h-3 w-3 rounded-full ring-4 ring-white',
                        entry.decision === 'Approved' ? 'bg-success' : 'bg-danger',
                      ].join(' ')}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={entry.decision} size="sm" />
                        <span className="font-semibold text-navy">
                          {entry.authority}
                        </span>
                      </div>
                      <span className="text-caption text-muted">
                        {formatTimestamp(entry.decidedAt)}
                      </span>
                    </div>
                    {entry.remarks && (
                      <p className="mt-2 text-caption leading-relaxed text-slate-700">
                        <strong className="text-navy">Remarks:</strong>{' '}
                        {entry.remarks}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-muted">
                {booking.approvalAuthority
                  ? `Awaiting Campus Administrator verification (requires ${booking.approvalAuthority} permission). No approval decisions recorded yet.`
                  : 'Direct booking confirmed automatically — no authority review required.'}
              </p>
            )}
          </section>
        </div>

        {/* Right Sidebar: Space Info & Status Metadata */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-card-title font-semibold text-navy">
              Space Information
            </h2>
            <dl className="space-y-3 text-body">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="text-muted">Space Code</dt>
                <dd className="font-mono font-semibold text-navy">
                  {booking.spaceCode}
                </dd>
              </div>
              {booking.spaceCategory && (
                <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                  <dt className="text-muted">Category</dt>
                  <dd className="font-medium text-navy">
                    {booking.spaceCategory}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="flex items-center gap-1.5 text-muted">
                  <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  Building
                </dt>
                <dd className="font-medium text-navy">{booking.building}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-1.5 text-muted">
                  <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                  Floor
                </dt>
                <dd className="font-medium text-navy">{booking.floor}</dd>
              </div>
            </dl>
          </section>

          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <h2 className="text-card-title font-semibold text-navy">
              Reservation Metadata
            </h2>
            <dl className="space-y-3 text-body">
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="text-muted">Reference ID</dt>
                <dd className="font-mono text-caption font-semibold text-navy">
                  {booking.referenceCode ?? booking.id}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="text-muted">Current Status</dt>
                <dd>
                  <StatusBadge status={booking.status} size="sm" />
                </dd>
              </div>
              {booking.approvalAuthority && (
                <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                  <dt className="flex items-center gap-1.5 text-muted">
                    <ShieldCheck
                      className="h-4 w-4 text-warning"
                      aria-hidden="true"
                    />
                    Authority
                  </dt>
                  <dd className="font-medium text-navy">
                    {booking.approvalAuthority}
                  </dd>
                </div>
              )}
              <div className="space-y-1">
                <dt className="text-caption text-muted">Submitted On</dt>
                <dd className="text-caption font-medium text-navy">
                  {formatTimestamp(booking.createdAt)}
                </dd>
              </div>
              {booking.cancelledAt && (
                <div className="space-y-1 border-t border-border/70 pt-2.5">
                  <dt className="text-caption text-muted">Cancelled On</dt>
                  <dd className="text-caption font-medium text-navy">
                    {formatTimestamp(booking.cancelledAt)}
                  </dd>
                </div>
              )}
            </dl>
          </section>
        </aside>
      </div>

      <CancelBookingDialog
        booking={dialogOpen ? booking : null}
        isSubmitting={isCancelling}
        error={cancelError}
        onClose={() => {
          if (!isCancelling) {
            setDialogOpen(false);
            setCancelError(null);
          }
        }}
        onConfirm={handleConfirmCancellation}
      />
    </div>
  );
}
