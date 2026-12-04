import { getSupabaseClient } from '@/services/supabase';
import type {
  NotificationRecord,
  NotificationServiceErrorCode,
  NotificationType,
} from '@/types/notification';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_NOTIFICATIONS_LIMIT = 40;
const MAX_NOTIFICATIONS_LIMIT = 100;

interface RawNotificationRow {
  id: string;
  user_id: string;
  booking_id: string | null;
  booking_reference_code: string | null;
  notification_type: NotificationType;
  title: string;
  message: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

const NOTIFICATION_SELECT_FIELDS = `
  id,
  user_id,
  booking_id,
  booking_reference_code,
  notification_type,
  title,
  message,
  is_read,
  read_at,
  created_at
`;

export class NotificationServiceError extends Error {
  public readonly code: NotificationServiceErrorCode;

  constructor(code: NotificationServiceErrorCode, message: string) {
    super(message);
    this.name = 'NotificationServiceError';
    this.code = code;
  }
}

function mapNotificationRow(row: RawNotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    bookingId: row.booking_id ?? null,
    bookingReferenceCode: row.booking_reference_code ?? null,
    type: row.notification_type,
    title: row.title,
    message: row.message,
    isRead: Boolean(row.is_read),
    readAt: row.read_at ?? null,
    createdAt: row.created_at,
  };
}

function mapSupabaseNotificationError(error: {
  code?: string | null;
  message?: string | null;
}): NotificationServiceError {
  const code = (error.code ?? '').trim();
  const message = (error.message ?? '').trim();
  const lower = message.toLowerCase();

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return new NotificationServiceError(
      'UNAUTHORIZED',
      'You are not authorized to access or update these notifications.',
    );
  }

  if (code === 'P0002' || lower.includes('not found')) {
    return new NotificationServiceError(
      'NOT_FOUND',
      'The requested notification could not be found.',
    );
  }

  if (
    code === '22023' ||
    code === '23514' ||
    lower.includes('valid notification id')
  ) {
    return new NotificationServiceError(
      'VALIDATION_ERROR',
      message || 'Invalid notification request.',
    );
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('timed out')
  ) {
    return new NotificationServiceError(
      'NETWORK_ERROR',
      'Network error while loading notifications. Please try again.',
    );
  }

  return new NotificationServiceError(
    'UNKNOWN',
    message || 'Unable to process notification request right now.',
  );
}

/**
 * Computes the destination path for a notification when linked to a booking.
 */
export function getNotificationTargetPath(
  notification: Pick<NotificationRecord, 'bookingId' | 'bookingReferenceCode'>,
): string | null {
  const target =
    notification.bookingReferenceCode?.trim() ||
    notification.bookingId?.trim() ||
    '';
  return target ? `/bookings/${target}` : null;
}

/**
 * Fetches persistent notifications strictly belonging to the authenticated user.
 */
export async function fetchMyNotifications(
  userId: string,
  limit: number = DEFAULT_NOTIFICATIONS_LIMIT,
): Promise<NotificationRecord[]> {
  const normalizedUserId = userId.trim();
  if (!UUID_REGEX.test(normalizedUserId)) {
    throw new NotificationServiceError(
      'UNAUTHENTICATED',
      'A valid authenticated user UUID is required to load notifications.',
    );
  }

  const safeLimit = Math.max(
    1,
    Math.min(MAX_NOTIFICATIONS_LIMIT, Math.trunc(limit) || DEFAULT_NOTIFICATIONS_LIMIT),
  );

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('notifications')
    .select(NOTIFICATION_SELECT_FIELDS)
    .eq('user_id', normalizedUserId)
    .order('created_at', { ascending: false })
    .limit(safeLimit);

  if (error) {
    throw mapSupabaseNotificationError(error);
  }

  return ((data as unknown as RawNotificationRow[] | null) ?? []).map(
    mapNotificationRow,
  );
}

/**
 * Marks a single owner notification as read via the hardened `mark_notification_read` RPC.
 */
export async function markNotificationAsRead(
  notificationId: string,
): Promise<NotificationRecord> {
  const normalizedId = notificationId.trim();
  if (!UUID_REGEX.test(normalizedId)) {
    throw new NotificationServiceError(
      'VALIDATION_ERROR',
      'A valid notification UUID is required.',
    );
  }

  const client = getSupabaseClient();
  const { data, error } = await client.rpc('mark_notification_read', {
    p_notification_id: normalizedId,
  });

  if (error) {
    throw mapSupabaseNotificationError(error);
  }

  const row = Array.isArray(data)
    ? ((data[0] as RawNotificationRow | undefined) ?? null)
    : (data as RawNotificationRow | null);

  if (!row) {
    throw new NotificationServiceError(
      'NOT_FOUND',
      'The notification could not be updated.',
    );
  }

  return mapNotificationRow(row);
}

/**
 * Marks all unread notifications belonging to the authenticated user as read
 * via the hardened `mark_all_notifications_read` RPC.
 */
export async function markAllNotificationsAsRead(): Promise<number> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('mark_all_notifications_read');

  if (error) {
    throw mapSupabaseNotificationError(error);
  }

  return typeof data === 'number' && Number.isFinite(data) ? data : 0;
}
