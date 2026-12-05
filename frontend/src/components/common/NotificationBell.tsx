import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock3,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '@/context/NotificationContext';
import { getNotificationTargetPath } from '@/services/notificationService';
import type { NotificationRecord, NotificationType } from '@/types/notification';
import { formatCampusDateTime } from '@/utils/bookingAvailability';

function getNotificationVisual(type: NotificationType) {
  switch (type) {
    case 'booking_confirmed':
    case 'booking_approved':
      return {
        icon: CheckCircle2,
        badgeClass:
          'bg-emerald-400/12 text-emerald-300 ring-emerald-400/25',
      };
    case 'booking_pending_approval':
      return {
        icon: Clock3,
        badgeClass: 'bg-amber-400/12 text-amber-300 ring-amber-400/25',
      };
    case 'booking_rejected':
      return {
        icon: XCircle,
        badgeClass: 'bg-rose-500/12 text-rose-300 ring-rose-400/25',
      };
  }
}

/**
 * Header notification bell button and popover panel backed by persistent owner notifications.
 */
export function NotificationBell() {
  const navigate = useNavigate();
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const {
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
  } = useNotifications();

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleToggle = () => {
    const nextOpen = !isOpen;
    setIsOpen(nextOpen);
    clearActionError();
    if (nextOpen) {
      void refreshNotifications({ silent: notifications.length > 0 });
    }
  };

  const handleOpenNotification = (item: NotificationRecord) => {
    if (!item.isRead) {
      void markAsRead(item.id);
    }

    const targetPath = getNotificationTargetPath(item);
    setIsOpen(false);
    if (targetPath) {
      navigate(targetPath);
    }
  };

  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={isOpen}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        title="Notifications"
        className={[
          'relative inline-flex h-9 w-9 items-center justify-center rounded-control border transition-all',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40',
          isOpen
            ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
            : 'border-white/[0.09] bg-[#0D1526] text-slate-300 hover:border-cyan-400/35 hover:bg-[#131D33] hover:text-white',
        ].join(' ')}
      >
        <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 inline-flex min-w-[1.15rem] items-center justify-center rounded-full bg-cyan-400 px-1 py-0.5 text-[10px] leading-none font-bold text-[#04121F] ring-2 ring-[#080F20]"
          >
            {unreadLabel}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Booking notifications"
          className="fixed inset-x-3 top-[4.5rem] z-40 overflow-hidden rounded-panel border border-white/12 bg-[#0D1526]/95 shadow-2xl backdrop-blur-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-96"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#131D33]/80 px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-navy">Notifications</h2>
              {unreadCount > 0 && (
                <span className="inline-flex items-center rounded-pill bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-primary ring-1 ring-blue-200/80">
                  {unreadCount} unread
                </span>
              )}
              {isRefreshing && (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin text-muted"
                  aria-label="Refreshing notifications"
                />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isMarkingAll}
                  onClick={() => void markAllAsRead()}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary transition-colors hover:bg-blue-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  {isMarkingAll ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Mark all read</span>
                </button>
              )}
              <button
                type="button"
                disabled={isLoading || isRefreshing}
                onClick={() => void refreshNotifications({ silent: false })}
                aria-label="Refresh notifications"
                title="Refresh notifications"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-navy disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <RefreshCw
                  className={[
                    'h-3.5 w-3.5',
                    isLoading || isRefreshing ? 'animate-spin' : '',
                  ].join(' ')}
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="flex items-center gap-2 border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-danger"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{actionError}</span>
            </div>
          )}

          {/* Body */}
          <div className="max-h-[min(24rem,calc(100vh-9rem))] overflow-y-auto">
            {isLoading && notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
                <Loader2
                  className="h-6 w-6 animate-spin text-primary"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-muted">
                  Loading your notifications...
                </p>
              </div>
            ) : error && notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 px-4 py-8 text-center">
                <AlertCircle
                  className="h-6 w-6 text-danger"
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-navy">
                  Unable to load notifications
                </p>
                <p className="text-xs text-muted">{error}</p>
                <button
                  type="button"
                  onClick={() => void refreshNotifications({ silent: false })}
                  className="inline-flex items-center gap-1.5 rounded-control border border-border bg-white px-3 py-1.5 text-xs font-semibold text-navy transition-colors hover:bg-blue-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Try Again
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 px-5 py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface text-primary ring-1 ring-border">
                  <Bell className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-1 text-sm font-semibold text-navy">
                  No notifications yet
                </p>
                <p className="text-xs text-muted">
                  Booking confirmations and Administrator review updates will appear here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-border/80">
                {notifications.map((item) => {
                  const visual = getNotificationVisual(item.type);
                  const Icon = visual.icon;
                  const targetPath = getNotificationTargetPath(item);
                  const isMarkingOne = markingIds.has(item.id);

                  return (
                    <li
                      key={item.id}
                      className={item.isRead ? 'bg-transparent' : 'bg-cyan-400/[0.06]'}
                    >
                      <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-white/[0.04]">
                        <span
                          className={[
                            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                            visual.badgeClass,
                          ].join(' ')}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>

                        <div className="min-w-0 flex-1 space-y-1">
                          <button
                            type="button"
                            onClick={() => handleOpenNotification(item)}
                            className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-sm"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-navy">
                                {item.title}
                              </span>
                              {!item.isRead && (
                                <span
                                  aria-label="Unread"
                                  className="h-2 w-2 shrink-0 rounded-full bg-primary"
                                />
                              )}
                            </div>

                            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                              {item.message}
                            </p>

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
                              <span>{formatCampusDateTime(item.createdAt)}</span>
                              {targetPath && (
                                <span className="font-semibold text-primary">
                                  View booking →
                                </span>
                              )}
                            </div>
                          </button>

                          {!item.isRead && (
                            <div className="pt-0.5">
                              <button
                                type="button"
                                disabled={isMarkingOne || isMarkingAll}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void markAsRead(item.id);
                                }}
                                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-blue-100/70 hover:text-navy disabled:opacity-50"
                              >
                                {isMarkingOne ? (
                                  <Loader2
                                    className="h-3 w-3 animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                )}
                                <span>Mark as read</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
