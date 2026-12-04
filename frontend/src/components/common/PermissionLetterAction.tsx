import { ExternalLink, FileText } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { ActiveSignedAttachmentLink } from '@/hooks/usePermissionLetterViewer';
import { getBookingViewerKey } from '@/hooks/usePermissionLetterViewer';
import type { BookingRecord } from '@/types/booking';

export interface PermissionLetterFeedbackProps {
  booking: BookingRecord;
  error?: string | null;
  activeLink?: ActiveSignedAttachmentLink | null;
  onDismissError?: () => void;
}

/**
 * Renders non-sensitive error or short-lived signed-link status/expiry feedback
 * without exposing raw storage paths or full signed URLs in visible text.
 */
export function PermissionLetterFeedback({
  booking,
  error = null,
  activeLink = null,
}: PermissionLetterFeedbackProps) {
  const bookingKey = getBookingViewerKey(booking);
  const matchingLink =
    activeLink && activeLink.bookingKey === bookingKey ? activeLink : null;

  if (!error && !matchingLink) {
    return null;
  }

  return (
    <div className="space-y-1.5">
      {error && (
        <p
          role="alert"
          className="rounded-control border border-red-200 bg-red-50 px-3 py-2 text-caption font-medium text-danger"
        >
          {error}
        </p>
      )}

      {matchingLink && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-blue-200 bg-blue-50/70 px-3 py-2 text-caption text-navy"
        >
          {matchingLink.expired ? (
            <span className="text-amber-800">
              Temporary viewing link expired. Click{' '}
              <strong>View Permission Letter</strong> to generate a new link.
            </span>
          ) : (
            <>
              <span>
                Secure temporary link ready for{' '}
                <strong>{matchingLink.filename}</strong> (expires in{' '}
                {matchingLink.expiresInSeconds}s).
              </span>
              <a
                href={matchingLink.signedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline"
              >
                <span>Open Document</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export interface PermissionLetterViewRowProps {
  booking: BookingRecord;
  isLoading?: boolean;
  error?: string | null;
  activeLink?: ActiveSignedAttachmentLink | null;
  onView?: (booking: BookingRecord) => void;
}

/**
 * Displays attached permission-letter metadata and a secure View action backed by
 * short-lived Supabase signed URLs.
 */
export function PermissionLetterViewRow({
  booking,
  isLoading = false,
  error = null,
  activeLink = null,
  onView,
}: PermissionLetterViewRowProps) {
  const displayName =
    booking.attachment?.originalFilename ?? booking.permissionLetterFileName;
  const hasStorageObject = Boolean(booking.attachment?.id);

  if (!displayName && !hasStorageObject) {
    return (
      <span className="text-caption text-muted">
        No permission letter attached.
      </span>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-2 rounded-control border border-blue-100 bg-blue-50/70 px-3 py-1.5 text-caption font-medium text-navy">
          <FileText
            className="h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>{displayName ?? 'Permission Letter'}</span>
        </span>

        {hasStorageObject && onView ? (
          <Button
            variant="outline"
            size="sm"
            isLoading={isLoading}
            leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
            onClick={() => onView(booking)}
          >
            {isLoading ? 'Generating Link...' : 'View Permission Letter'}
          </Button>
        ) : (
          <span className="text-caption text-muted">
            Attachment file reference is unavailable for viewing.
          </span>
        )}
      </div>

      <PermissionLetterFeedback
        booking={booking}
        error={error}
        activeLink={activeLink}
      />
    </div>
  );
}
