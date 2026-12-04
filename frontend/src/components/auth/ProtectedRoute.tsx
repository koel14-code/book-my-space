import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { useAuth } from '@/context/AuthContext';
import {
  isAdminRole,
  isApprovalAuthorityRole,
} from '@/utils/bookingEligibility';

function resolveSafeRedirectTarget(rawFrom: unknown): string {
  if (typeof rawFrom !== 'string' || !rawFrom.startsWith('/')) {
    return '/';
  }
  if (rawFrom.startsWith('/login') || rawFrom.startsWith('/signup')) {
    return '/';
  }
  return rawFrom;
}

/**
 * Guards application routes against unauthenticated access while preserving intended destination.
 */
export function ProtectedRoute() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface px-4">
        <div className="w-full max-w-md">
          <LoadingState size="lg" message="Restoring your session..." />
        </div>
      </div>
    );
  }

  if (!user) {
    const intendedPath = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: resolveSafeRedirectTarget(intendedPath) }}
      />
    );
  }

  return <Outlet />;
}

/**
 * Guards approval workflow routes so only the central Campus Administrator (`Admin`)
 * or assigned institutional approval authorities may access them.
 * Waits for both auth restoration and Supabase profile loading to complete before evaluating role.
 */
export function AuthorityRoute() {
  const { user, profile, isLoading, isProfileLoading } = useAuth();
  const location = useLocation();

  if (isLoading || isProfileLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <div className="w-full max-w-md">
          <LoadingState
            size="lg"
            message="Verifying your authority permissions..."
          />
        </div>
      </div>
    );
  }

  if (!user) {
    const intendedPath = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: resolveSafeRedirectTarget(intendedPath) }}
      />
    );
  }

  if (!isApprovalAuthorityRole(profile?.role)) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <EmptyState
          icon={ShieldAlert}
          heading="Administrator or authority access required"
          description="Only the designated Campus Administrator or assigned approval authorities can access the Booking Approvals queue."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link to="/bookings">
                <Button variant="primary" size="sm">
                  Go to My Bookings
                </Button>
              </Link>
              <Link to="/spaces">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Discover Campus Spaces
                </Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  return <Outlet />;
}

/**
 * Guards Admin Dashboard and Space Management routes strictly for authenticated
 * users whose Supabase profile role is exactly `'Admin'`.
 */
export function AdminRoute() {
  const { user, profile, isLoading, isProfileLoading } = useAuth();
  const location = useLocation();

  if (isLoading || isProfileLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center px-4">
        <div className="w-full max-w-md">
          <LoadingState
            size="lg"
            message="Verifying administrator permissions..."
          />
        </div>
      </div>
    );
  }

  if (!user) {
    const intendedPath = `${location.pathname}${location.search}${location.hash}`;
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: resolveSafeRedirectTarget(intendedPath) }}
      />
    );
  }

  if (!isAdminRole(profile?.role)) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <EmptyState
          icon={ShieldAlert}
          heading="Central Administrator access required"
          description="Only the designated Central Administrator can access the Admin Dashboard and Space Management console."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link to="/bookings">
                <Button variant="primary" size="sm">
                  Go to My Bookings
                </Button>
              </Link>
              <Link to="/spaces">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Discover Campus Spaces
                </Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  return <Outlet />;
}

/**
 * Prevents authenticated users from staying on /login or /signup routes.
 */
export function PublicOnlyRoute() {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface px-4">
        <div className="w-full max-w-md">
          <LoadingState size="lg" message="Checking session..." />
        </div>
      </div>
    );
  }

  if (user) {
    const fromState = (location.state as { from?: unknown } | null)?.from;
    const destination = resolveSafeRedirectTarget(fromState);
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
}
