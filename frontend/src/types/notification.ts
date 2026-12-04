/**
 * Canonical persistent notification types emitted atomically by backend booking RPCs.
 */
export type NotificationType =
  | 'booking_confirmed'
  | 'booking_pending_approval'
  | 'booking_approved'
  | 'booking_rejected';

/**
 * Persistent owner-scoped notification stored in `public.notifications`.
 */
export interface NotificationRecord {
  id: string;
  userId: string;
  bookingId: string | null;
  bookingReferenceCode: string | null;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export type NotificationServiceErrorCode =
  | 'UNAUTHENTICATED'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';
