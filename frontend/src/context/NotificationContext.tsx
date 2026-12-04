import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import {
  fetchMyNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  NotificationServiceError,
} from '@/services/notificationService';
import type { NotificationRecord } from '@/types/notification';

const FOCUS_REFRESH_COOLDOWN_MS = 2_000;

export interface NotificationRefreshOptions {
  silent?: boolean;
}

export interface NotificationContextValue {
  notifications: NotificationRecord[];
  unreadCount: number;
  isLoading: boolean;
  isRefreshing: boolean;
  isMarkingAll: boolean;
  markingIds: ReadonlySet<string>;
  error: string | null;
  actionError: string | null;
  refreshNotifications: (options?: NotificationRefreshOptions) => Promise<void>;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  clearActionError: () => void;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined,
);

export interface NotificationProviderProps {
  children: ReactNode;
}

/**
 * Manages authenticated owner notifications synced across auth transitions,
 * route navigation, window focus, booking creation, and approval decisions.
 */
export function NotificationProvider({ children }: NotificationProviderProps) {
  const { user, session, isLoading: isAuthLoading } = useAuth();
  const location = useLocation();

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [markingIds, setMarkingIds] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const lastFetchedAtRef = useRef(0);
  const activeUserIdRef = useRef<string | null>(null);
  const previousRouteKeyRef = useRef<string | null>(null);

  const userId = session && user ? user.id : null;
  const routeKey = `${location.pathname}${location.search}`;

  const clearActionError = useCallback(() => {
    setActionError(null);
  }, []);

  const refreshNotifications = useCallback(
    async (options: NotificationRefreshOptions = {}) => {
      const seq = ++requestSeqRef.current;
      const silent = Boolean(options.silent);

      if (isAuthLoading) {
        return;
      }

      if (!userId) {
        activeUserIdRef.current = null;
        setNotifications([]);
        setError(null);
        setActionError(null);
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
        setError(null);
      }

      try {
        const records = await fetchMyNotifications(userId);
        if (seq !== requestSeqRef.current) return;
        lastFetchedAtRef.current = Date.now();
        setNotifications(records);
        setError(null);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        const message =
          err instanceof NotificationServiceError
            ? err.message
            : 'Unable to load notifications from Supabase.';
        if (!silent || activeUserIdRef.current !== userId) {
          setError(message);
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [isAuthLoading, userId],
  );

  // Reset and fetch immediately on authentication state / user changes.
  useEffect(() => {
    if (isAuthLoading) {
      return;
    }

    if (!userId) {
      activeUserIdRef.current = null;
      requestSeqRef.current += 1;
      setNotifications([]);
      setError(null);
      setActionError(null);
      setIsLoading(false);
      setIsRefreshing(false);
      return;
    }

    const userChanged = activeUserIdRef.current !== userId;
    activeUserIdRef.current = userId;
    if (userChanged) {
      setNotifications([]);
      setError(null);
      setActionError(null);
    }

    void refreshNotifications({ silent: !userChanged });
  }, [isAuthLoading, userId, refreshNotifications]);

  // Refresh silently after route navigation changes while authenticated.
  useEffect(() => {
    if (previousRouteKeyRef.current === null) {
      previousRouteKeyRef.current = routeKey;
      return;
    }
    if (previousRouteKeyRef.current === routeKey) {
      return;
    }
    previousRouteKeyRef.current = routeKey;

    if (!isAuthLoading && userId) {
      void refreshNotifications({ silent: true });
    }
  }, [routeKey, isAuthLoading, userId, refreshNotifications]);

  // Refresh silently when returning focus to the browser tab/window.
  useEffect(() => {
    if (isAuthLoading || !userId) {
      return;
    }

    const handleResume = () => {
      if (document.visibilityState === 'hidden') return;
      const elapsed = Date.now() - lastFetchedAtRef.current;
      if (elapsed < FOCUS_REFRESH_COOLDOWN_MS) return;
      void refreshNotifications({ silent: true });
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [isAuthLoading, userId, refreshNotifications]);

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!userId) return;
      const existing = notifications.find((item) => item.id === notificationId);
      if (!existing || existing.isRead) return;

      setActionError(null);
      setMarkingIds((prev) => {
        const next = new Set(prev);
        next.add(notificationId);
        return next;
      });

      try {
        const updated = await markNotificationAsRead(notificationId);
        setNotifications((prev) =>
          prev.map((item) => (item.id === updated.id ? updated : item)),
        );
      } catch (err) {
        setActionError(
          err instanceof NotificationServiceError
            ? err.message
            : 'Unable to mark notification as read.',
        );
      } finally {
        setMarkingIds((prev) => {
          const next = new Set(prev);
          next.delete(notificationId);
          return next;
        });
      }
    },
    [userId, notifications],
  );

  const markAllAsRead = useCallback(async () => {
    if (!userId || isMarkingAll) return;
    const hasUnread = notifications.some((item) => !item.isRead);
    if (!hasUnread) return;

    setIsMarkingAll(true);
    setActionError(null);

    try {
      await markAllNotificationsAsRead();
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) =>
          item.isRead ? item : { ...item, isRead: true, readAt: item.readAt ?? nowIso },
        ),
      );
      await refreshNotifications({ silent: true });
    } catch (err) {
      setActionError(
        err instanceof NotificationServiceError
          ? err.message
          : 'Unable to mark all notifications as read.',
      );
    } finally {
      setIsMarkingAll(false);
    }
  }, [userId, isMarkingAll, notifications, refreshNotifications]);

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.isRead).length,
    [notifications],
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      isLoading,
      isRefreshing,
      isMarkingAll,
      markingIds,
      error,
      actionError,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
      clearActionError,
    }),
    [
      notifications,
      unreadCount,
      isLoading,
      isRefreshing,
      isMarkingAll,
      markingIds,
      error,
      actionError,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
      clearActionError,
    ],
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

/**
 * Accesses the persistent owner notification state and actions.
 */
export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
