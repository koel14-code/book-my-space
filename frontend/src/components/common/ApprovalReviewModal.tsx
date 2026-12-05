import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Info,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { PermissionLetterViewRow } from '@/components/common/PermissionLetterAction';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  ActiveSignedAttachmentLink,
} from '@/hooks/usePermissionLetterViewer';
import type { BookingRecord, ReviewerAuthority } from '@/types/booking';
import { canReviewBooking } from '@/utils/bookingEligibility';

export interface ApprovalReviewModalProps {
  /** Booking selected for authority inspection/review; closed when null. */
  booking: BookingRecord | null;
  /** Authenticated reviewer's verified role (`Admin` centrally or section authority). */
  reviewerAuthority: ReviewerAuthority | null;
  /** Authenticated reviewer's user UUID for self-review prevention. */
  currentUserId?: string | null;
  /** Whether a review decision RPC is currently in flight. */
  isSubmitting?: boolean;
  /** Optional server error message from the latest submission attempt. */
  submitError?: string | null;
  /** Optional handler invoked to view the attached permission letter via signed URL. */
  onViewAttachment?: (booking: BookingRecord) => void;
  /** True while generating a temporary signed link for this booking's attachment. */
  isViewingAttachment?: boolean;
  /** Optional error message when generating/opening the attachment fails. */
  attachmentError?: string | null;
  /** Optional active short-lived signed URL link state for this booking. */
  activeAttachmentLink?: ActiveSignedAttachmentLink | null;
  /** Closes the modal without modifying the booking. */
  onClose: () => void;
  /** Approves the booking with optional remarks. */
  onApprove: (booking: BookingRecord, remarks?: string) => void | Promise<void>;
  /** Rejects the booking with a mandatory reason. */
  onReject: (booking: BookingRecord, reason: string) => void | Promise<void>;
}

function formatDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Accessible review modal for inspecting booking requests and recording approval/rejection decisions.
 */
export function ApprovalReviewModal({
  booking,
  reviewerAuthority,
  currentUserId = null,
  isSubmitting = false,
  submitError = null,
  onViewAttachment,
  isViewingAttachment = false,
  attachmentError = null,
  activeAttachmentLink = null,
  onClose,
  onApprove,
  onReject,
}: ApprovalReviewModalProps) {
  const titleId = useId();
  const remarksId = useId();
  const errorId = useId();
  const [remarks, setRemarks] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  useEffect(() => {
    setRemarks('');
    setReasonError(null);
  }, [booking?.id]);

  useEffect(() => {
    if (!booking) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [booking, isSubmitting, onClose]);

  if (!booking) return null;

  const reviewEligibility = canReviewBooking(
    booking,
    reviewerAuthority,
    currentUserId,
  );
  const history = booking.approvalHistory ?? [];

  const handleApproveClick = () => {
    if (!reviewEligibility.canApprove || isSubmitting) return;
    if (remarks.trim().length > 1000) {
      setReasonError('Review remarks must not exceed 1000 characters.');
      return;
    }
    setReasonError(null);
    void onApprove(booking, remarks.trim() || undefined);
  };

  const handleRejectClick = () => {
    if (!reviewEligibility.canReject || isSubmitting) return;
    const trimmed = remarks.trim();
    if (!trimmed) {
      setReasonError('Please provide a rejection reason before rejecting this request.');
      return;
    }
    if (trimmed.length > 1000) {
      setReasonError('Rejection reason must not exceed 1000 characters.');
      return;
    }
    setReasonError(null);
    void onReject(booking, trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/80 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-panel border border-white/12 bg-[#0D1526] p-6 shadow-2xl sm:p-7"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-caption font-semibold text-primary">
                {booking.referenceCode ?? booking.id}
              </span>
              <StatusBadge status={booking.status} size="sm" />
            </div>
            <h2 id={titleId} className="text-xl font-bold text-navy">
              {booking.spaceName}
            </h2>
            <p className="text-caption text-muted">
              {booking.spaceCode}
              {booking.spaceCategory ? ` · ${booking.spaceCategory}` : ''} ·{' '}
              {booking.building} ({booking.floor})
            </p>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close review modal"
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-surface hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Booking Details */}
        <div className="mt-5 space-y-5">
          <dl className="grid gap-3 rounded-card border border-border bg-surface p-4 text-caption sm:grid-cols-2">
            <div className="flex items-center gap-2 text-slate-700">
              <Calendar className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <dt className="text-muted">Date:</dt>
              <dd className="font-semibold text-navy">{booking.bookingDate}</dd>
            </div>

            <div className="flex items-center gap-2 text-slate-700">
              <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <dt className="text-muted">Time:</dt>
              <dd className="font-semibold text-navy">
                {booking.startTime} – {booking.endTime}
              </dd>
            </div>

            <div className="flex items-center gap-2 text-slate-700">
              <Users className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <dt className="text-muted">Participants:</dt>
              <dd className="font-semibold text-navy">
                {booking.participantCount} people
              </dd>
            </div>

            <div className="flex items-center gap-2 text-slate-700">
              <ShieldCheck className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <dt className="text-muted">Required Signatory:</dt>
              <dd className="font-semibold text-navy">
                {booking.approvalAuthority ?? 'Unassigned'}
              </dd>
            </div>

            <div className="flex items-center gap-2 text-slate-700 sm:col-span-2">
              <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <dt className="text-muted">Submitted On:</dt>
              <dd className="font-medium text-navy">
                {formatDateTime(booking.createdAt)}
              </dd>
            </div>
          </dl>

          <dl className="space-y-3 rounded-card border border-border bg-white p-4 text-body">
            <div>
              <dt className="text-caption font-semibold uppercase tracking-wide text-muted">
                Purpose
              </dt>
              <dd className="mt-0.5 font-medium text-navy">{booking.purpose}</dd>
            </div>

            <div className="border-t border-border/70 pt-3">
              <dt className="text-caption font-semibold uppercase tracking-wide text-muted">
                Additional Notes
              </dt>
              <dd className="mt-0.5 text-slate-600">
                {booking.additionalNotes || 'No additional notes provided.'}
              </dd>
            </div>

            <div className="border-t border-border/70 pt-3">
              <dt className="text-caption font-semibold uppercase tracking-wide text-muted">
                Permission Letter
              </dt>
              <dd className="mt-1">
                <PermissionLetterViewRow
                  booking={booking}
                  isLoading={isViewingAttachment}
                  error={attachmentError}
                  activeLink={activeAttachmentLink}
                  onView={onViewAttachment}
                />
              </dd>
            </div>
          </dl>

          {/* Approval History */}
          {history.length > 0 && (
            <section className="space-y-2.5 rounded-card border border-border bg-surface p-4">
              <h3 className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wide text-navy">
                <History className="h-4 w-4 text-primary" aria-hidden="true" />
                Approval History
              </h3>
              <ul className="space-y-2">
                {history.map((entry, idx) => (
                  <li
                    key={`${entry.decidedAt}-${idx}`}
                    className="rounded-control border border-border bg-white p-3 text-caption"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={entry.decision} size="sm" />
                        <span className="font-semibold text-navy">
                          {entry.authority}
                        </span>
                      </div>
                      <span className="text-muted">
                        {formatDateTime(entry.decidedAt)}
                      </span>
                    </div>
                    {entry.remarks && (
                      <p className="mt-1.5 text-slate-700">
                        <strong className="text-navy">Remarks:</strong>{' '}
                        {entry.remarks}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Review Controls or Lock Notice */}
          {reviewEligibility.allowed ? (
            <section className="space-y-4 rounded-card border border-blue-200 bg-blue-50/35 p-4">
              {reviewEligibility.approveDisabledReason && (
                <div
                  role="note"
                  className="flex items-start gap-2 rounded-control border border-amber-200 bg-amber-50 px-3 py-2.5 text-caption text-amber-900"
                >
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <span>{reviewEligibility.approveDisabledReason}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor={remarksId}
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Review Remarks / Rejection Reason{' '}
                  <span className="font-normal text-muted">
                    (Optional for approval, required for rejection)
                  </span>
                </label>
                <textarea
                  id={remarksId}
                  rows={3}
                  maxLength={1000}
                  disabled={isSubmitting}
                  value={remarks}
                  onChange={(event) => {
                    setRemarks(event.target.value);
                    if (reasonError && event.target.value.trim().length <= 1000) {
                      setReasonError(null);
                    }
                  }}
                  placeholder="Enter approval notes or a clear reason if rejecting this request..."
                  aria-invalid={Boolean(reasonError)}
                  aria-describedby={reasonError ? errorId : undefined}
                  className={[
                    'w-full rounded-control border bg-white p-3 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-surface',
                    reasonError
                      ? 'border-danger focus:border-danger focus:ring-danger/20'
                      : 'border-border focus:border-primary focus:ring-primary/20',
                  ].join(' ')}
                />
                {reasonError && (
                  <p
                    id={errorId}
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {reasonError}
                  </p>
                )}
              </div>

              {submitError && (
                <p
                  role="alert"
                  className="rounded-control border border-red-200 bg-red-50 px-3 py-2.5 text-caption font-medium text-danger"
                >
                  {submitError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <Button
                  variant="outline"
                  size="md"
                  disabled={isSubmitting}
                  onClick={onClose}
                >
                  Close
                </Button>
                <Button
                  variant="danger"
                  size="md"
                  disabled={!reviewEligibility.canReject || isSubmitting}
                  leftIcon={<XCircle className="h-4 w-4" />}
                  onClick={handleRejectClick}
                >
                  {isSubmitting ? 'Submitting...' : 'Reject Request'}
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  disabled={!reviewEligibility.canApprove || isSubmitting}
                  leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  onClick={handleApproveClick}
                  className="bg-success hover:bg-green-700 focus-visible:ring-success/40"
                >
                  {isSubmitting ? 'Submitting...' : 'Approve Request'}
                </Button>
              </div>
            </section>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3">
              <div className="flex items-center gap-2 text-caption text-muted">
                <Info className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{reviewEligibility.reason}</span>
              </div>
              <Button variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
