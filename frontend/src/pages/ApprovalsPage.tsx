import {
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Clock3,
  ExternalLink,
  FileText,
  Layers,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApprovalReviewModal,
  PermissionLetterFeedback,
} from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  StatCard,
  StatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import {
  getBookingViewerKey,
  usePermissionLetterViewer,
} from '@/hooks/usePermissionLetterViewer';
import {
  BookingServiceError,
  fetchAuthorityBookings,
  reviewBooking,
} from '@/services/bookingService';
import type { ApprovalAuthority, BookingRecord } from '@/types/booking';
import {
  formatCampusDate,
  formatCampusDateTime,
  formatCampusTimeRange,
} from '@/utils/bookingAvailability';
import {
  canReviewBooking,
  isApprovalAuthorityRole,
} from '@/utils/bookingEligibility';

type SignatoryFilter = 'All' | ApprovalAuthority;

const SIGNATORY_FILTERS: { value: SignatoryFilter; label: string }[] = [
  { value: 'All', label: 'All Categories' },
  { value: 'HOD', label: 'HOD' },
  { value: 'Principal / Registrar', label: 'Principal / Registrar' },
  { value: 'Faculty Coordinator', label: 'Faculty Coordinator' },
  { value: 'Librarian', label: 'Librarian' },
];

function formatSubmissionDate(isoString: string): string {
  return formatCampusDateTime(isoString);
}

/**
 * Authority approval queue page (/approvals) scoped to the authenticated user's
 * verified Supabase `profile.role` and backed by `review_booking` RPC.
 */
export function ApprovalsPage() {
  const { user, session, profile, isLoading: isAuthLoading, isProfileLoading } =
    useAuth();
  const { refreshNotifications } = useNotifications();
  const requestIdRef = useRef(0);
  const reviewingRef = useRef(false);

  const reviewerAuthority = isApprovalAuthorityRole(profile?.role)
    ? profile.role
    : null;

  const {
    loadingBookingKey,
    attachmentError,
    activeLink,
    openAttachment,
    clearAttachmentFeedback,
  } = usePermissionLetterViewer({
    userId: user?.id,
    role: reviewerAuthority,
  });

  const [authorityBookings, setAuthorityBookings] = useState<BookingRecord[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [signatoryFilter, setSignatoryFilter] = useState<SignatoryFilter>('All');
  const [selectedBooking, setSelectedBooking] = useState<BookingRecord | null>(
    null,
  );
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [notification, setNotification] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadAuthorityBookings = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (isAuthLoading || isProfileLoading) {
      setIsLoading(true);
      setLoadError(null);
      return;
    }

    if (!session || !user || !reviewerAuthority) {
      setAuthorityBookings([]);
      setLoadError(
        'Only the designated Campus Administrator or assigned approval authorities can load this queue.',
      );
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const records = await fetchAuthorityBookings(reviewerAuthority);
      if (currentRequestId !== requestIdRef.current) return;
      setAuthorityBookings(
        records.filter(
          (b) => b.status === 'Pending Approval' && Boolean(b.approvalAuthority),
        ),
      );
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;
      setAuthorityBookings([]);
      setLoadError(
        error instanceof BookingServiceError
          ? error.message
          : 'Unable to load approval requests from Supabase.',
      );
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [isAuthLoading, isProfileLoading, session, user, reviewerAuthority]);

  useEffect(() => {
    setSelectedBooking(null);
    setReviewError(null);
    clearAttachmentFeedback();
    void loadAuthorityBookings();
  }, [loadAuthorityBookings, clearAttachmentFeedback]);

  const pendingBookings = useMemo(
    () =>
      authorityBookings.filter(
        (b) => b.status === 'Pending Approval' && Boolean(b.approvalAuthority),
      ),
    [authorityBookings],
  );

  const counts = useMemo(() => {
    const withLetter = pendingBookings.filter((b) =>
      Boolean(b.permissionLetterFileName || b.attachment),
    ).length;
    const readyToApprove = pendingBookings.filter((b) => {
      const eligibility = canReviewBooking(b, reviewerAuthority, user?.id);
      return eligibility.canApprove;
    }).length;
    const expiredSlots = pendingBookings.filter((b) => {
      const eligibility = canReviewBooking(b, reviewerAuthority, user?.id);
      return eligibility.allowed && !eligibility.canApprove;
    }).length;

    const bySignatory: Record<SignatoryFilter, number> = {
      All: pendingBookings.length,
      HOD: pendingBookings.filter((b) => b.approvalAuthority === 'HOD').length,
      'Principal / Registrar': pendingBookings.filter(
        (b) => b.approvalAuthority === 'Principal / Registrar',
      ).length,
      'Faculty Coordinator': pendingBookings.filter(
        (b) => b.approvalAuthority === 'Faculty Coordinator',
      ).length,
      Librarian: pendingBookings.filter(
        (b) => b.approvalAuthority === 'Librarian',
      ).length,
    };

    return {
      totalPending: pendingBookings.length,
      withLetter,
      readyToApprove,
      expiredSlots,
      bySignatory,
    };
  }, [pendingBookings, reviewerAuthority, user?.id]);

  const filteredRequests = useMemo(() => {
    if (reviewerAuthority !== 'Admin' || signatoryFilter === 'All') {
      return pendingBookings;
    }
    return pendingBookings.filter(
      (b) => b.approvalAuthority === signatoryFilter,
    );
  }, [pendingBookings, reviewerAuthority, signatoryFilter]);

  const handleDecision = async (
    booking: BookingRecord,
    decision: 'Approved' | 'Rejected',
    remarks?: string,
  ) => {
    if (reviewingRef.current || !reviewerAuthority) return;

    if (!booking.dbId) {
      setReviewError('Booking database identifier is missing.');
      return;
    }

    reviewingRef.current = true;
    setIsSubmittingReview(true);
    setReviewError(null);

    try {
      const updated = await reviewBooking({
        bookingId: booking.dbId,
        decision,
        remarks,
      });

      setSelectedBooking(null);
      await loadAuthorityBookings();
      void refreshNotifications({ silent: true });
      setNotification({
        type: 'success',
        message:
          decision === 'Approved'
            ? `Approved ${updated.referenceCode ?? updated.id} (${updated.spaceName}) as ${reviewerAuthority}. Status updated to Confirmed.`
            : `Rejected ${updated.referenceCode ?? updated.id} (${updated.spaceName}) as ${reviewerAuthority}.`,
      });
    } catch (error) {
      const message =
        error instanceof BookingServiceError
          ? error.message
          : 'Unable to submit your review decision. Please try again.';
      setReviewError(message);
    } finally {
      reviewingRef.current = false;
      setIsSubmittingReview(false);
    }
  };

  const handleApprove = (booking: BookingRecord, remarks?: string) =>
    handleDecision(booking, 'Approved', remarks);

  const handleReject = (booking: BookingRecord, reason: string) =>
    handleDecision(booking, 'Rejected', reason);

  return (
    <div className="space-y-8">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Authority Review Queue
          </span>
        }
        title="Booking Approvals"
        description={
          reviewerAuthority === 'Admin'
            ? 'Review pending campus space booking requests and verify uploaded permission letters across all space categories.'
            : 'Review pending campus space booking requests assigned to your verified institutional authority role.'
        }
        actions={
          reviewerAuthority && (
            <div className="inline-flex items-center gap-2 rounded-control border border-white/[0.14] bg-[#091020]/80 px-3.5 py-2 text-caption font-semibold text-slate-100 backdrop-blur-xs">
              <ShieldCheck
                className="h-4 w-4 text-cyan-300"
                aria-hidden="true"
              />
              <span>
                {reviewerAuthority === 'Admin'
                  ? 'Central Administrator (All Categories)'
                  : `Signed-in Role: ${reviewerAuthority}`}
              </span>
            </div>
          )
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
        aria-label="Approval queue summary statistics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <StatCard
          label="Pending Approval"
          value={counts.totalPending}
          icon={Layers}
          tone="warning"
        />
        <StatCard
          label="Ready for Approval"
          value={counts.readyToApprove}
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          label="With Permission Letter"
          value={counts.withLetter}
          icon={FileText}
          tone="navy"
        />
        <StatCard
          label="Expired Slot Holds"
          value={counts.expiredSlots}
          icon={Clock3}
          tone="neutral"
        />
      </section>

      {isLoading ? (
        <LoadingState
          size="lg"
          variant="skeleton"
          message="Loading pending approval requests from Supabase..."
        />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load approval queue"
          description={loadError}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadAuthorityBookings()}
            >
              Try Again
            </Button>
          }
        />
      ) : pendingBookings.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          heading={
            reviewerAuthority === 'Admin'
              ? 'No pending booking requests'
              : `No pending requests assigned to ${reviewerAuthority ?? 'your authority'}`
          }
          description="Only bookings with Pending Approval status appear in this queue. Approved, rejected, and direct confirmed bookings are handled automatically."
        />
      ) : (
        <section aria-label="Pending approval requests" className="space-y-5">
          {/* Signatory Category Filter Bar (Central Admin) */}
          <div className="flex flex-col gap-3 rounded-panel border border-border bg-white p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
            {reviewerAuthority === 'Admin' ? (
              <div
                role="group"
                aria-label="Filter pending requests by signatory category"
                className="flex flex-wrap gap-2"
              >
                {SIGNATORY_FILTERS.map(({ value, label }) => {
                  const active = signatoryFilter === value;
                  const count = counts.bySignatory[value];

                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSignatoryFilter(value)}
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
            ) : (
              <p className="text-caption font-medium text-navy">
                Pending Approval Requests for {reviewerAuthority}
              </p>
            )}

            <p className="shrink-0 text-caption text-muted">
              Showing{' '}
              <span className="font-semibold text-navy">
                {filteredRequests.length}
              </span>{' '}
              of{' '}
              <span className="font-semibold text-navy">
                {pendingBookings.length}
              </span>{' '}
              pending
            </p>
          </div>

          {filteredRequests.length > 0 ? (
            <div className="grid gap-4">
              {filteredRequests.map((booking) => {
                const bookingKey = getBookingViewerKey(booking);
                const isPending = booking.status === 'Pending Approval';
                const eligibility = canReviewBooking(
                  booking,
                  reviewerAuthority,
                  user?.id,
                );
                const hasAttachmentObject = Boolean(booking.attachment?.id);
                const cardAttachmentError =
                  attachmentError?.bookingKey === bookingKey
                    ? attachmentError.message
                    : null;
                const cardActiveLink =
                  activeLink?.bookingKey === bookingKey ? activeLink : null;

                return (
                  <article
                    key={bookingKey}
                    className="rounded-card border border-border bg-white p-5 shadow-card transition-all ease-ui hover:border-primary/30 hover:shadow-card-hover sm:p-6"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-caption font-semibold text-primary">
                            {booking.referenceCode ?? booking.id}
                          </span>
                          <span className="text-caption text-muted">·</span>
                          <span className="text-caption font-medium text-muted">
                            {booking.spaceCode}
                          </span>
                          {booking.spaceCategory && (
                            <span className="inline-flex items-center rounded-pill bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                              {booking.spaceCategory}
                            </span>
                          )}
                        </div>

                        <h2 className="text-card-title font-semibold text-navy">
                          {booking.spaceName}
                        </h2>

                        <p className="flex items-center gap-1.5 text-caption text-muted">
                          <Building2
                            className="h-3.5 w-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <span>
                            {booking.building} · {booking.floor} · Submitted{' '}
                            {formatSubmissionDate(booking.createdAt)}
                          </span>
                        </p>
                      </div>

                      <StatusBadge status={booking.status} />
                    </div>

                    <dl className="mt-4 grid gap-3 rounded-control border border-border/80 bg-surface p-3.5 text-caption sm:grid-cols-3">
                      <div className="flex items-center gap-2 text-slate-700">
                        <Calendar
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <dt className="sr-only">Booking Date</dt>
                        <dd className="font-medium text-navy">
                          {formatCampusDate(booking.bookingDate)}
                        </dd>
                      </div>

                      <div className="flex items-center gap-2 text-slate-700">
                        <Clock
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <dt className="sr-only">Time Window (IST)</dt>
                        <dd>
                          {formatCampusTimeRange(
                            booking.startTime,
                            booking.endTime,
                          )}
                        </dd>
                      </div>

                      <div className="flex items-center gap-2 text-slate-700">
                        <Users
                          className="h-3.5 w-3.5 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <dt className="sr-only">Participants</dt>
                        <dd>{booking.participantCount} participants</dd>
                      </div>
                    </dl>

                    <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4 text-caption lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600">
                        <span>
                          <strong className="text-navy">Purpose:</strong>{' '}
                          {booking.purpose}
                        </span>

                        {booking.approvalAuthority && (
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck
                              className="h-3.5 w-3.5 text-warning"
                              aria-hidden="true"
                            />
                            Signatory:{' '}
                            <strong className="text-navy">
                              {booking.approvalAuthority}
                            </strong>
                          </span>
                        )}

                        {booking.permissionLetterFileName && (
                          <span className="inline-flex items-center gap-1">
                            <FileText
                              className="h-3.5 w-3.5 text-primary"
                              aria-hidden="true"
                            />
                            {booking.permissionLetterFileName}
                          </span>
                        )}

                        {isPending && eligibility.approveDisabledReason && (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                            End time passed (approval locked)
                          </span>
                        )}

                        {isPending && user?.id && booking.userId === user.id && (
                          <span className="inline-flex items-center gap-1 font-medium text-muted">
                            <ShieldCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Own request (self-review disabled)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {hasAttachmentObject && (
                          <Button
                            variant="outline"
                            size="sm"
                            isLoading={loadingBookingKey === bookingKey}
                            leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                            onClick={() => void openAttachment(booking)}
                          >
                            {loadingBookingKey === bookingKey
                              ? 'Generating Link...'
                              : 'View Permission Letter'}
                          </Button>
                        )}

                        <Button
                          variant={
                            isPending && eligibility.allowed
                              ? 'primary'
                              : 'outline'
                          }
                          size="sm"
                          onClick={() => {
                            setReviewError(null);
                            setSelectedBooking(booking);
                          }}
                        >
                          {isPending && eligibility.allowed
                            ? 'Review Request'
                            : 'View Details'}
                        </Button>
                      </div>
                    </div>

                    {(cardAttachmentError || cardActiveLink) && (
                      <div className="mt-3">
                        <PermissionLetterFeedback
                          booking={booking}
                          error={cardAttachmentError}
                          activeLink={cardActiveLink}
                        />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              icon={ShieldCheck}
              heading="No matching pending requests"
              description="There are no Pending Approval requests matching the selected signatory category."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSignatoryFilter('All')}
                >
                  Show All Pending Requests
                </Button>
              }
            />
          )}
        </section>
      )}

      <ApprovalReviewModal
        booking={selectedBooking}
        reviewerAuthority={reviewerAuthority}
        currentUserId={user?.id ?? null}
        isSubmitting={isSubmittingReview}
        submitError={reviewError}
        onViewAttachment={(target) => void openAttachment(target)}
        isViewingAttachment={
          selectedBooking !== null &&
          loadingBookingKey === getBookingViewerKey(selectedBooking)
        }
        attachmentError={
          selectedBooking !== null &&
          attachmentError?.bookingKey === getBookingViewerKey(selectedBooking)
            ? attachmentError.message
            : null
        }
        activeAttachmentLink={
          selectedBooking !== null &&
          activeLink?.bookingKey === getBookingViewerKey(selectedBooking)
            ? activeLink
            : null
        }
        onClose={() => {
          if (!isSubmittingReview) {
            setSelectedBooking(null);
            setReviewError(null);
          }
        }}
        onApprove={handleApprove}
        onReject={handleReject}
      />
    </div>
  );
}
