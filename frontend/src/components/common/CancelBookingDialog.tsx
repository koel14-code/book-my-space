import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useId } from 'react';
import { Button } from '@/components/ui/Button';
import type { BookingRecord } from '@/types/booking';

export interface CancelBookingDialogProps {
  /** Booking targeted for cancellation; dialog stays closed when null. */
  booking: BookingRecord | null;
  /** Whether a cancellation request is currently in flight. */
  isSubmitting?: boolean;
  /** Optional inline error message from a failed cancellation attempt. */
  error?: string | null;
  /** Invoked when the user chooses to keep the booking or closes the dialog. */
  onClose: () => void;
  /** Invoked when the user confirms cancellation. */
  onConfirm: (booking: BookingRecord) => void | Promise<void>;
}

/**
 * Accessible confirmation modal guarding irreversible booking cancellations.
 */
export function CancelBookingDialog({
  booking,
  isSubmitting = false,
  error = null,
  onClose,
  onConfirm,
}: CancelBookingDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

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
        aria-describedby={descriptionId}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-panel border border-white/12 bg-[#0D1526] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-red-50 text-danger ring-1 ring-red-200">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id={titleId}
                className="text-card-title font-semibold text-navy"
              >
                Cancel Booking Request
              </h2>
              <p className="mt-0.5 font-mono text-caption font-semibold text-primary">
                {booking.referenceCode ?? booking.id}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close confirmation dialog"
            className="rounded-md p-1 text-muted transition-colors hover:bg-surface hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <dl className="space-y-2 rounded-control border border-border bg-surface p-3.5 text-caption">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted">Space</dt>
              <dd className="text-right font-semibold text-navy">
                {booking.spaceName}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted">Date</dt>
              <dd className="font-medium text-navy">{booking.bookingDate}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted">Time Slot</dt>
              <dd className="font-medium text-navy">
                {booking.startTime} – {booking.endTime}
              </dd>
            </div>
          </dl>

          <p
            id={descriptionId}
            className="rounded-control border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-caption leading-relaxed text-danger"
          >
            Warning: Cancelling this booking cannot be undone. The record will
            remain in your booking history with Cancelled status.
          </p>

          {error && (
            <p
              role="alert"
              className="rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-caption font-medium text-danger"
            >
              {error}
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            size="md"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Keep Booking
          </Button>
          <Button
            variant="danger"
            size="md"
            disabled={isSubmitting}
            onClick={() => void onConfirm(booking)}
          >
            {isSubmitting ? 'Cancelling...' : 'Confirm Cancellation'}
          </Button>
        </div>
      </div>
    </div>
  );
}
