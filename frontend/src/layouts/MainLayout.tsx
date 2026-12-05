import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarCheck2,
  Clock3,
  Compass,
  LayoutGrid,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NotificationBell } from '@/components/common';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import {
  isAdminRole,
  isApprovalAuthorityRole,
} from '@/utils/bookingEligibility';

const baseNavItems = [
  { to: '/', label: 'Discover', icon: Compass, end: true },
  { to: '/spaces', label: 'Spaces', icon: LayoutGrid, end: false },
  { to: '/map', label: 'Map', icon: MapPin, end: false },
  { to: '/bookings', label: 'Bookings', icon: CalendarCheck2, end: false },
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

const landingSectionLinks = [
  { href: '#discover-console', label: 'Search' },
  { href: '#live-availability', label: 'Availability' },
  { href: '#campus-map', label: 'Campus Map' },
  { href: '#reservations-feed', label: 'Reservations' },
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
 * Quiet-futuristic application shell with top navigation bar, responsive mobile bottom
 * navigation bar, role-aware links, notifications, and restrained dark footer.
 */
export function MainLayout() {
  const { user, profile, isProfileLoading, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isLandingRoute = location.pathname === '/';
  const showApprovalsNav =
    !isProfileLoading && isApprovalAuthorityRole(profile?.role);
  const showAdminNav = !isProfileLoading && isAdminRole(profile?.role);
  const visibleNavItems = [
    ...baseNavItems,
    ...(showApprovalsNav ? [approvalsNavItem] : []),
    ...(showAdminNav ? adminNavItems : []),
  ];

  const mobileBottomItems = user
    ? baseNavItems
    : [
        { to: '/', label: 'Discover', icon: Compass, end: true },
        { to: '/spaces', label: 'Spaces', icon: LayoutGrid, end: false },
        { to: '/map', label: 'Map', icon: MapPin, end: false },
        { to: '/login', label: 'Sign In', icon: LogIn, end: false },
        { to: '/signup', label: 'Register', icon: UserPlus, end: false },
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
    setMobileMenuOpen(false);
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#060B18] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#080F20]/88 backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <NavLink
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="group flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/50"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/30 bg-[#101B33] text-cyan-300 shadow-xs transition-transform duration-200 group-hover:scale-[1.03]">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <span className="font-display block text-sm font-bold tracking-tight text-slate-50">
                BOOK MY SPACE
              </span>
              <span className="block text-[11px] font-medium text-slate-400">
                Find It. Book It. Use It.
              </span>
            </div>
          </NavLink>

          {/* Desktop Navigation */}
          {user ? (
            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0D1526]/90 p-1 lg:flex"
            >
              {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    [
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium whitespace-nowrap transition-all',
                      isActive
                        ? 'bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-400/30'
                        : 'text-slate-300 hover:bg-white/[0.05] hover:text-white',
                    ].join(' ')
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          ) : (
            <nav
              aria-label="Landing sections"
              className="hidden items-center gap-6 lg:flex"
            >
              {landingSectionLinks.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="text-[13px] font-medium text-slate-300 transition-colors hover:text-cyan-300"
                >
                  {item.label}
                </a>
              ))}
            </nav>
          )}

          {/* Right Controls */}
          <div className="flex items-center gap-2.5">
            {user ? (
              <>
                <NotificationBell />

                <Link
                  to="/profile"
                  title="View and edit your profile"
                  className="hidden items-center gap-2.5 rounded-xl border border-white/[0.09] bg-[#0D1526] px-2.5 py-1.5 transition-all hover:border-cyan-400/35 hover:bg-[#131D33] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40 sm:flex"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-400/15 text-[11px] font-bold text-cyan-200"
                  >
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="max-w-28 truncate text-xs font-semibold text-slate-100">
                        {displayName}
                      </p>
                      <span className="rounded-pill border border-violet-400/30 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                        {displayRole}
                      </span>
                    </div>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label="Sign out"
                  title="Sign out"
                  className="hidden h-9 items-center gap-1.5 rounded-control border border-white/10 bg-[#0D1526] px-2.5 text-xs font-semibold text-slate-300 transition-colors hover:border-rose-400/40 hover:bg-rose-500/10 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40 sm:inline-flex"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <div className="hidden items-center gap-2.5 sm:flex">
                <Link to="/login">
                  <Button variant="outline" size="sm">
                    Sign In
                  </Button>
                </Link>
                <Link to="/signup">
                  <Button
                    variant="primary"
                    size="sm"
                    rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
                  >
                    Get Started
                  </Button>
                </Link>
              </div>
            )}

            {(showApprovalsNav || showAdminNav || !user) && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-white/12 bg-[#0D1526] text-slate-200 transition-colors hover:border-cyan-400/40 lg:hidden"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Menu className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Drawer for Extra Governance/Auth Actions */}
        {mobileMenuOpen && (
          <div className="border-t border-white/[0.08] bg-[#0B1325] px-4 py-4 shadow-xl lg:hidden">
            {user ? (
              <div className="space-y-3">
                <nav
                  aria-label="Additional workspace navigation"
                  className="grid grid-cols-2 gap-2"
                >
                  {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        [
                          'inline-flex items-center gap-2 rounded-control px-3 py-2 text-xs font-semibold transition-colors',
                          isActive
                            ? 'bg-cyan-400/15 text-cyan-200 ring-1 ring-cyan-400/30'
                            : 'bg-[#131D33] text-slate-300 hover:text-white',
                        ].join(' ')
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0 text-cyan-300" />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </nav>
                <div className="flex items-center justify-between border-t border-white/10 pt-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-100">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-violet-300">{displayRole}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<LogOut className="h-3.5 w-3.5" />}
                    onClick={handleSignOut}
                  >
                    Logout
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <nav className="grid grid-cols-2 gap-2">
                  {landingSectionLinks.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className="rounded-control bg-[#131D33] px-3 py-2 text-xs font-semibold text-slate-200"
                    >
                      {item.label}
                    </a>
                  ))}
                </nav>
                <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                  <Link to="/login" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="outline" size="sm" fullWidth>
                      Sign In
                    </Button>
                  </Link>
                  <Link to="/signup" onClick={() => setMobileMenuOpen(false)}>
                    <Button variant="primary" size="sm" fullWidth>
                      Get Started
                    </Button>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      <main
        className={
          isLandingRoute
            ? 'w-full flex-1'
            : 'mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8'
        }
      >
        <Outlet />
      </main>

      <footer className="border-t border-white/[0.08] bg-[#070D1D] pb-24 text-slate-400 lg:pb-0">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 md:grid-cols-12">
            <div className="space-y-2.5 md:col-span-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/25 bg-[#101B33] text-cyan-300">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold tracking-tight text-slate-100">
                    BOOK MY SPACE
                  </p>
                  <p className="text-[11px] font-medium text-cyan-300">
                    Find It. Book It. Use It.
                  </p>
                </div>
              </div>
              <p className="max-w-sm text-xs leading-relaxed text-slate-400">
                Intelligent campus room discovery, Asia/Kolkata weekly schedules,
                conflict-free booking guarantees, and role-governed approvals.
              </p>
            </div>

            <div className="space-y-2.5 md:col-span-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                Navigation
              </h3>
              <ul className="space-y-1.5 text-xs">
                <li>
                  <Link to="/spaces" className="transition-colors hover:text-cyan-300">
                    Discover Spaces
                  </Link>
                </li>
                <li>
                  <Link to="/map" className="transition-colors hover:text-cyan-300">
                    Campus Map
                  </Link>
                </li>
                <li>
                  <Link to="/bookings" className="transition-colors hover:text-cyan-300">
                    My Bookings
                  </Link>
                </li>
                <li>
                  <Link to="/profile" className="transition-colors hover:text-cyan-300">
                    Profile
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5 md:col-span-4">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                System Status
              </h3>
              <div className="space-y-2 rounded-card border border-white/[0.08] bg-[#0D1526] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Campus Clock</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-200">
                    <Clock3 className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                    Asia/Kolkata (IST)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Availability Feed</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Supabase Connected
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/[0.07] pt-5 text-[11px] text-slate-500 sm:flex-row">
            <span>
              © 2026 BOOK MY SPACE — Smart Campus Space Discovery &amp; Reservation System
            </span>
            <span>PostgreSQL RLS &amp; Hardened RPC Engine</span>
          </div>
        </div>
      </footer>

      {/* Mobile Responsive Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.1] bg-[#080F20]/94 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5">
          {mobileBottomItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'relative flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors',
                  isActive
                    ? 'text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 h-0.5 w-8 rounded-full bg-cyan-400"
                    />
                  )}
                  <Icon
                    className={[
                      'h-4 w-4 shrink-0',
                      isActive ? 'text-cyan-300' : 'text-slate-400',
                    ].join(' ')}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
