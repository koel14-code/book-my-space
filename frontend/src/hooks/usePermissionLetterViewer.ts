import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AttachmentServiceError,
  DEFAULT_SIGNED_URL_TTL_SECONDS,
  getAuthorizedBookingAttachmentUrl,
} from '@/services/attachmentService';
import type { UserRole } from '@/types/auth';
import type { BookingRecord } from '@/types/booking';

export interface ActiveSignedAttachmentLink {
  bookingKey: string;
  filename: string;
  signedUrl: string;
  expiresAt: string;
  expiresInSeconds: number;
  expired: boolean;
}

export interface AttachmentViewerError {
  bookingKey: string;
  message: string;
}

export interface UsePermissionLetterViewerOptions {
  userId?: string | null;
  role?: UserRole | null;
  expiresInSeconds?: number;
}

export function getBookingViewerKey(booking: BookingRecord): string {
  return booking.dbId ?? booking.referenceCode ?? booking.id;
}

/**
 * Shared React hook for generating and opening short-lived signed URLs for authorized
 * booking permission letters with loading, expiration, and safe error handling.
 */
export function usePermissionLetterViewer({
  userId,
  role,
  expiresInSeconds = DEFAULT_SIGNED_URL_TTL_SECONDS,
}: UsePermissionLetterViewerOptions) {
  const requestIdRef = useRef(0);
  const openingKeyRef = useRef<string | null>(null);
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [loadingBookingKey, setLoadingBookingKey] = useState<string | null>(
    null,
  );
  const [attachmentError, setAttachmentError] =
    useState<AttachmentViewerError | null>(null);
  const [activeLink, setActiveLink] =
    useState<ActiveSignedAttachmentLink | null>(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current !== null) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearExpiryTimer();
    };
  }, [clearExpiryTimer]);

  const clearAttachmentFeedback = useCallback(() => {
    requestIdRef.current += 1;
    openingKeyRef.current = null;
    clearExpiryTimer();
    setLoadingBookingKey(null);
    setAttachmentError(null);
    setActiveLink(null);
  }, [clearExpiryTimer]);

  const openAttachment = useCallback(
    async (booking: BookingRecord) => {
      const bookingKey = getBookingViewerKey(booking);
      if (openingKeyRef.current === bookingKey) return;

      const currentRequestId = ++requestIdRef.current;
      openingKeyRef.current = bookingKey;
      clearExpiryTimer();
      setLoadingBookingKey(bookingKey);
      setAttachmentError(null);
      setActiveLink(null);

      try {
        const result = await getAuthorizedBookingAttachmentUrl({
          booking,
          viewerUserId: userId ?? undefined,
          viewerRole: role ?? undefined,
          expiresInSeconds,
        });

        if (currentRequestId !== requestIdRef.current) return;

        const filename =
          booking.attachment?.originalFilename ??
          booking.permissionLetterFileName ??
          'Permission Letter';

        setActiveLink({
          bookingKey,
          filename,
          signedUrl: result.signedUrl,
          expiresAt: result.expiresAt,
          expiresInSeconds: result.expiresInSeconds,
          expired: false,
        });

        expiryTimerRef.current = setTimeout(() => {
          setActiveLink((prev) =>
            prev && prev.bookingKey === bookingKey
              ? { ...prev, signedUrl: '', expired: true }
              : prev,
          );
        }, result.expiresInSeconds * 1000);

        if (typeof window !== 'undefined') {
          window.open(result.signedUrl, '_blank', 'noopener,noreferrer');
        }
      } catch (error) {
        if (currentRequestId !== requestIdRef.current) return;

        const message =
          error instanceof AttachmentServiceError
            ? error.message
            : 'Unable to open the permission letter right now. Please try again.';

        setAttachmentError({ bookingKey, message });
      } finally {
        if (openingKeyRef.current === bookingKey) {
          openingKeyRef.current = null;
        }
        if (currentRequestId === requestIdRef.current) {
          setLoadingBookingKey(null);
        }
      }
    },
    [userId, role, expiresInSeconds, clearExpiryTimer],
  );

  return {
    loadingBookingKey,
    attachmentError,
    activeLink,
    openAttachment,
    clearAttachmentFeedback,
  };
}
