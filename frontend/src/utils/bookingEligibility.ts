import type { UserRole } from '@/types/auth';
import type { BookingRecord, ReviewerAuthority } from '@/types/booking';
import { getTimeIntervalMs } from '@/utils/bookingAvailability';

export interface ActionEligibility {
  allowed: boolean;
  reason?: string;
}

export interface ReviewEligibility extends ActionEligibility {
  canApprove: boolean;
  canReject: boolean;
  approveDisabledReason?: string;
}

const APPROVAL_AUTHORITY_ROLE_SET: ReadonlySet<UserRole> = new Set<UserRole>([
  'Admin',
  'Faculty Coordinator',
  'HOD',
  'Principal / Registrar',
  'Librarian',
]);

/**
 * Returns true when an authenticated user's profile role is authorized to access
 * the booking approval queue (`Admin` centrally or future section authorities;
 * excludes `Student` and `Faculty`).
 */
export function isApprovalAuthorityRole(
  role: UserRole | null | undefined,
): role is ReviewerAuthority {
  return Boolean(role && APPROVAL_AUTHORITY_ROLE_SET.has(role));
}

/**
 * Returns true strictly for the Central Administrator account (`Admin`).
 * Excludes Students, Faculty, and section approval authorities.
 */
export function isAdminRole(role: UserRole | null | undefined): boolean {
  return role === 'Admin';
}

/**
 * Parses a booking's scheduled end timestamp in campus local time (Asia/Kolkata,
 * supporting midnight rollover).
 */
export function getBookingEndDateTime(booking: BookingRecord): Date | null {
  const interval = getTimeIntervalMs(
    booking.bookingDate,
    booking.startTime,
    booking.endTime,
  );
  return interval ? new Date(interval.endMs) : null;
}

/**
 * Determines whether a booking can be cancelled under the campus reservation rules.
 */
export function canCancelBooking(
  booking: BookingRecord,
  now: Date = new Date(),
): ActionEligibility {
  if (booking.status === 'Cancelled') {
    return {
      allowed: false,
      reason: 'This booking has already been cancelled.',
    };
  }

  if (booking.status === 'Rejected') {
    return {
      allowed: false,
      reason: 'Rejected bookings cannot be cancelled.',
    };
  }

  const endDateTime = getBookingEndDateTime(booking);
  if (!endDateTime || endDateTime.getTime() <= now.getTime()) {
    return {
      allowed: false,
      reason: 'Bookings whose scheduled end time has passed cannot be cancelled.',
    };
  }

  if (booking.status === 'Pending Approval' || booking.status === 'Confirmed') {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'This booking is not eligible for cancellation.',
  };
}

/**
 * Determines whether the provided reviewer (`Admin` centrally or specific section authority)
 * is permitted to approve or reject a booking, enforcing scope matching, status checks,
 * self-review prevention, and end-time expiry rules.
 */
export function canReviewBooking(
  booking: BookingRecord,
  authority: ReviewerAuthority | null | undefined,
  reviewerUserId?: string | null,
  now: Date = new Date(),
): ReviewEligibility {
  if (!booking.approvalAuthority) {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: 'Direct bookings do not require authority approval.',
    };
  }

  if (!authority || !isApprovalAuthorityRole(authority)) {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: 'An authorized reviewer role is required to review requests.',
    };
  }

  if (authority !== 'Admin' && booking.approvalAuthority !== authority) {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: `Assigned to ${booking.approvalAuthority}. Only that authority may review this request.`,
    };
  }

  if (reviewerUserId && booking.userId === reviewerUserId) {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: 'You cannot approve or reject your own booking request.',
    };
  }

  if (booking.status === 'Cancelled') {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: 'Cancelled bookings cannot be reviewed.',
    };
  }

  if (booking.status === 'Confirmed') {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: 'This booking has already been approved.',
    };
  }

  if (booking.status === 'Rejected') {
    return {
      allowed: false,
      canApprove: false,
      canReject: false,
      reason: 'This booking has already been rejected.',
    };
  }

  if (booking.status === 'Pending Approval') {
    const endDateTime = getBookingEndDateTime(booking);
    if (!endDateTime || endDateTime.getTime() <= now.getTime()) {
      return {
        allowed: true,
        canApprove: false,
        canReject: true,
        approveDisabledReason:
          'This booking can no longer be approved because its scheduled end time has already passed. You may still reject it with remarks to clear the pending request.',
      };
    }

    return {
      allowed: true,
      canApprove: true,
      canReject: true,
    };
  }

  return {
    allowed: false,
    canApprove: false,
    canReject: false,
    reason: 'This booking is not eligible for review.',
  };
}

/**
 * Determines whether the caller is authorized to view a booking's attached permission letter.
 * Mirrors `booking_attachments_select_authorized` and `permission_letters_select_authorized` RLS:
 * only the booking owner or the matching assigned approval authority may view it.
 */
export function canViewBookingAttachment(
  booking: BookingRecord,
  viewerUserId: string | null | undefined,
  viewerRole: UserRole | null | undefined,
): ActionEligibility {
  if (!booking.attachment?.storagePath) {
    return {
      allowed: false,
      reason: 'No permission letter is attached to this booking.',
    };
  }

  const normalizedViewerId = viewerUserId?.trim().toLowerCase() ?? '';
  if (!normalizedViewerId) {
    return {
      allowed: false,
      reason: 'Authentication is required to view permission letters.',
    };
  }

  if (booking.userId.trim().toLowerCase() === normalizedViewerId) {
    return { allowed: true };
  }

  if (isApprovalAuthorityRole(viewerRole)) {
    if (!booking.approvalAuthority) {
      return {
        allowed: false,
        reason:
          'Direct bookings do not require administrative attachment review.',
      };
    }

    if (viewerRole === 'Admin') {
      const reviewedByAdmin =
        booking.reviewedBy?.trim().toLowerCase() === normalizedViewerId;
      if (booking.status === 'Pending Approval' || reviewedByAdmin) {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason:
          'Only pending booking requests or bookings you reviewed can be accessed administratively.',
      };
    }

    if (booking.approvalAuthority === viewerRole) {
      return { allowed: true };
    }

    return {
      allowed: false,
      reason:
        'You do not have permission to view attachments outside your assigned authority scope.',
    };
  }

  return {
    allowed: false,
    reason:
      "You do not have permission to view another user's permission letter.",
  };
}
