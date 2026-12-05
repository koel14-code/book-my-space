import {
  ArrowRight,
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { PermissionLetterFeedback } from '@/components/common/PermissionLetterAction';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { ActiveSignedAttachmentLink } from '@/hooks/usePermissionLetterViewer';
import type { BookingRecord, BookingStatus } from '@/types/booking';
import {
  formatCampusDate,
  formatCampusTimeRange,
} from '@/utils/bookingAvailability';
import { canCancelBooking } from '@/utils/bookingEligibility';
import {
  getBookAgainLocationState,
  isBookingEligibleForBookAgain,
} from '@/utils/bookingFilters';

export interface BookingCardProps {
  /** Persisted booking record to render. */
  booking: BookingRecord;
  /** Optional handler invoked when the user clicks Cancel Booking. */
  onRequestCancel?: (booking: BookingRecord) => void;
  /** Optional handler invoked when the user clicks View Permission Letter. */
  onViewAttachment?: (booking: BookingRecord) => void;
  /** True while generating a signed URL for this booking's permission letter. */
  isViewingAttachment?: boolean;
  /** Optional inline error when opening this booking's permission letter fails. */
  attachmentError?: string | null;
  /** Optional active short-lived signed link state for this booking. */
  activeAttachmentLink?: ActiveSignedAttachmentLink | null;
}

const leftBorderAccent: Record<BookingStatus, string> = {
  Confirmed: 'border-l-4 border-l-emerald-400',
  'Pending Approval': 'border-l-4 border-l-amber-400',
  Rejected: 'border-l-4 border-l-rose-400',
  Cancelled: 'border-l-4 border-l-slate-500',
};

/**
 * Dark graphite booking summary card with semantic status stripe and action controls.
 */
export function BookingCard({
  booking,
  onRequestCancel,
  onViewAttachment,
  isViewingAttachment = false,
  attachmentError = null,
  activeAttachmentLink = null,
}: BookingCardProps) {
  const cancellation = canCancelBooking(booking);
  const canBookAgain = isBookingEligibleForBookAgain(booking);
  const hasAttachmentObject = Boolean(booking.attachment?.id);
  const formattedDate = formatCampusDate(booking.bookingDate);
  const formattedTimeRange = formatCampusTimeRange(
    booking.startTime,
    booking.endTime,
  );

  return (
    <article
      className={[
        'rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all ease-ui hover:border-cyan-400/30 hover:bg-[#111C31] sm:p-6',
        leftBorderAccent[booking.status],
      ].join(' ')}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-cyan-400/25 bg-cyan-400/10 px-2 py-0.5 font-mono text-caption font-semibold text-cyan-300">
              {booking.referenceCode ?? booking.id}
            </span>
            <span className="rounded border border-white/10 bg-[#080F20] px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-300">
              {booking.spaceCode}
            </span>
            {booking.spaceCategory && (
              <span className="inline-flex items-center rounded-pill border border-violet-400/25 bg-violet-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                {booking.spaceCategory}
              </span>
            )}
          </div>

          <h2 className="text-card-title font-semibold text-slate-50">
            {booking.spaceName}
          </h2>

          <p className="flex items-center gap-1.5 text-caption text-slate-400">
            <Building2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
            <span>
              {booking.building} · {booking.floor}
            </span>
          </p>
        </div>

        <StatusBadge status={booking.status} />
      </div>

      <dl className="mt-4 grid gap-3 rounded-control border border-white/[0.06] bg-[#091020] p-3.5 text-caption sm:grid-cols-3">
        <div className="flex items-center gap-2 text-slate-300">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
          <dt className="sr-only">Booking Date</dt>
          <dd className="font-semibold text-slate-100">{formattedDate}</dd>
        </div>

        <div className="flex items-center gap-2 text-slate-300">
          <Clock className="h-3.5 w-3.5 shrink-0 text-violet-400" aria-hidden="true" />
          <dt className="sr-only">Time Window (IST)</dt>
          <dd className="tabular-nums font-medium">{formattedTimeRange}</dd>
        </div>

        <div className="flex items-center gap-2 text-slate-300">
          <Users className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
          <dt className="sr-only">Participants</dt>
          <dd className="tabular-nums">
            <strong className="font-semibold text-slate-100">
              {booking.participantCount}
            </strong>{' '}
            participants
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-col gap-3 border-t border-white/[0.07] pt-4 text-caption lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-300">
          <span>
            <strong className="text-slate-100">Purpose:</strong> {booking.purpose}
          </span>

          {booking.status === 'Pending Approval' && booking.approvalAuthority && (
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Pending Administrator review ·{' '}
              <strong className="text-slate-100">{booking.approvalAuthority}</strong>
            </span>
          )}

          {booking.status === 'Confirmed' && booking.reviewedByAuthority && (
            <span className="inline-flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Approved by{' '}
              <strong className="text-slate-100">{booking.reviewedByAuthority}</strong>
            </span>
          )}

          {booking.status === 'Rejected' && booking.rejectionReason && (
            <span className="inline-flex items-center gap-1 text-rose-300">
              <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                <strong>Reason:</strong> {booking.rejectionReason}
              </span>
            </span>
          )}

          {booking.permissionLetterFileName && (
            <span className="inline-flex items-center gap-1 text-slate-300">
              <FileText className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              {booking.permissionLetterFileName}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasAttachmentObject && onViewAttachment && (
            <Button
              variant="outline"
              size="sm"
              isLoading={isViewingAttachment}
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => onViewAttachment(booking)}
            >
              {isViewingAttachment
                ? 'Generating Link...'
                : 'View Permission Letter'}
            </Button>
          )}
          {cancellation.allowed && onRequestCancel && (
            <Button
              variant="danger"
              size="sm"
              leftIcon={<XCircle className="h-3.5 w-3.5" />}
              onClick={() => onRequestCancel(booking)}
            >
              Cancel Booking
            </Button>
          )}
          {canBookAgain && (
            <Link
              to={`/spaces/${booking.spaceId}/book`}
              state={getBookAgainLocationState(booking)}
            >
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
              >
                Book Again
              </Button>
            </Link>
          )}
          <Link to={`/bookings/${booking.referenceCode ?? booking.id}`}>
            <Button
              variant="outline"
              size="sm"
              rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
            >
              View Details
            </Button>
          </Link>
        </div>
      </div>

      {(attachmentError || activeAttachmentLink) && (
        <div className="mt-3">
          <PermissionLetterFeedback
            booking={booking}
            error={attachmentError}
            activeLink={activeAttachmentLink}
          />
        </div>
      )}
    </article>
  );
}
