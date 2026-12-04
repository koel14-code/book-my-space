import {
  BarChart3,
  Building2,
  CalendarCheck2,
  Clock3,
  Compass,
  LayoutGrid,
  LogOut,
  MapPin,
  ShieldCheck,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { NotificationBell } from '@/components/common';
import { useAuth } from '@/context/AuthContext';
import {
  isAdminRole,
  isApprovalAuthorityRole,
} from '@/utils/bookingEligibility';

const baseNavItems = [
  { to: '/', label: 'Discover', icon: Compass, end: true },
  { to: '/spaces', label: 'Spaces', icon: LayoutGrid, end: false },
  { to: '/map', label: 'Campus Map', icon: MapPin, end: false },
  { to: '/bookings', label: 'My Bookings', icon: CalendarCheck2, end: false },
  { to: '/profile', label: 'Profile', icon: User, end: false },
];

const approvalsNavItem = {
  to: '/approvals',
  label: 'Approvals',
  icon: ShieldCheck,
  end: false,
};

const adminNavItems = [
  { to: '/admin', label: 'Admin', icon: BarChart3, end: true },
  {
    to: '/admin/spaces',
    label: 'Manage Spaces',
    icon: SlidersHorizontal,
    end: false,
  },
];

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Shared application shell providing top navigation, authenticated user identity, and footer.
 */
export function MainLayout() {
  const { user, profile, isProfileLoading, signOut } = useAuth();
  const navigate = useNavigate();

  const showApprovalsNav =
    !isProfileLoading && isApprovalAuthorityRole(profile?.role);
  const showAdminNav = !isProfileLoading && isAdminRole(profile?.role);
  const visibleNavItems = [
    ...baseNavItems,
    ...(showApprovalsNav ? [approvalsNavItem] : []),
    ...(showAdminNav ? adminNavItems : []),
  ];

  const metadataName =
    typeof user?.user_metadata?.full_name === 'string'
      ? user.user_metadata.full_name
      : '';
  const displayEmail = profile?.email ?? user?.email ?? '';
  const displayName =
    profile?.fullName ||
    metadataName ||
    (displayEmail ? displayEmail.split('@')[0] : 'Campus User');
  const displayRole = profile?.role ?? 'Student';
  const initials = getInitials(displayName);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-surface text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/92 shadow-[0_1px_3px_0_rgb(15_23_42/0.04)] backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:flex-nowrap lg:px-6 lg:py-0">
          <NavLink
            to="/"
            className="group flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy to-blue-900 text-white shadow-sm ring-1 ring-navy/20 transition-transform group-hover:scale-[1.03]">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-sm font-bold tracking-tight text-navy">
                BOOK MY SPACE
              </span>
              <span className="block text-[11px] font-medium text-muted">
                Find It. Book It. Use It.
              </span>
            </div>
          </NavLink>

          <nav
            aria-label="Primary navigation"
            className="order-3 flex w-full flex-wrap items-center gap-1 border-t border-slate-100 pt-2 lg:order-2 lg:w-auto lg:flex-nowrap lg:gap-1 lg:border-t-0 lg:pt-0"
          >
            {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  [
                    'inline-flex flex-1 items-center justify-center gap-1.5 rounded-control px-2.5 py-2 text-xs font-semibold whitespace-nowrap transition-all lg:flex-initial lg:px-3 lg:text-[13px]',
                    isActive
                      ? 'bg-blue-50/90 text-primary ring-1 ring-blue-200/80 shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100/80 hover:text-navy',
                  ].join(' ')
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          {user && (
            <div className="order-2 flex items-center gap-2 lg:order-3">
              <NotificationBell />

              <Link
                to="/profile"
                title="View and edit your profile"
                className="flex items-center gap-2.5 rounded-xl border border-slate-200/90 bg-surface/90 px-2.5 py-1.5 transition-all hover:border-blue-200 hover:bg-blue-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-navy to-primary text-[11px] font-bold text-white shadow-2xs"
                >
                  {initials}
                </span>
                <div className="hidden min-w-0 sm:block">
                  <div className="flex items-center gap-1.5">
                    <p className="max-w-32 truncate text-xs font-semibold text-navy">
                      {displayName}
                    </p>
                    <span className="rounded-pill bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary ring-1 ring-blue-200/70">
                      {displayRole}
                    </span>
                  </div>
                  {displayEmail && (
                    <p className="max-w-40 truncate text-[11px] text-muted">
                      {displayEmail}
                    </p>
                  )}
                </div>
              </Link>

              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="inline-flex h-9 items-center gap-1.5 rounded-control border border-slate-200/90 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200/90 bg-white/95">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-4 text-center text-xs text-muted sm:flex-row sm:px-6 sm:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
            <span className="font-semibold text-navy">BOOK MY SPACE</span>
            <span aria-hidden="true">·</span>
            <span>Smart Campus Space Discovery &amp; Reservation System</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-pill border border-border bg-surface px-2.5 py-0.5 font-medium text-navy">
              <Clock3 className="h-3 w-3 text-primary" aria-hidden="true" />
              Asia/Kolkata (IST)
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-success">
              <span
                className="h-1.5 w-1.5 rounded-full bg-success"
                aria-hidden="true"
              />
              Live Supabase Connected
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
