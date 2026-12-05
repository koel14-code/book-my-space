import {
  ArrowRight,
  BarChart3,
  Building2,
  CalendarCheck2,
  Clock3,
  Compass,
  LayoutGrid,
  LogOut,
  MapPin,
  Menu,
  ShieldCheck,
  SlidersHorizontal,
  User,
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

const landingSectionLinks = [
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#categories', label: 'Categories' },
  { href: '#features', label: 'Features' },
  { href: '#availability', label: 'Availability' },
  { href: '#campus-map', label: 'Campus Map' },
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
 * Shared application shell adapting between the public flagship landing header
 * and the authenticated campus workspace navigation bar, paired with an editorial footer.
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
    <div className="flex min-h-screen flex-col bg-surface text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 shadow-[0_1px_3px_0_rgb(15_23_42/0.04)] backdrop-blur-md">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <NavLink
            to="/"
            onClick={() => setMobileMenuOpen(false)}
            className="group flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B132B] via-navy to-primary text-white shadow-sm ring-1 ring-navy/20 transition-transform duration-200 group-hover:scale-[1.04]">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <span className="font-display block text-sm font-extrabold tracking-tight text-navy">
                BOOK MY SPACE
              </span>
              <span className="block text-[11px] font-medium text-muted">
                Find It. Book It. Use It.
              </span>
            </div>
          </NavLink>

          {/* Desktop Navigation */}
          {user ? (
            <nav
              aria-label="Primary navigation"
              className="hidden items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-100/70 p-1 lg:flex"
            >
              {visibleNavItems.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    [
                      'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-all',
                      isActive
                        ? 'bg-white text-navy shadow-xs ring-1 ring-slate-200/80'
                        : 'text-slate-600 hover:bg-white/60 hover:text-navy',
                    ].join(' ')
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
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
                  className="text-[13px] font-semibold text-slate-600 transition-colors hover:text-navy"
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
                  className="hidden items-center gap-2.5 rounded-xl border border-slate-200/90 bg-surface/90 px-2.5 py-1.5 transition-all hover:border-blue-200 hover:bg-blue-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:flex"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-navy to-primary text-[11px] font-bold text-white shadow-2xs"
                  >
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="max-w-28 truncate text-xs font-semibold text-navy">
                        {displayName}
                      </p>
                      <span className="rounded-pill bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary ring-1 ring-blue-200/70">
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
                  className="hidden h-9 items-center gap-1.5 rounded-control border border-slate-200/90 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:inline-flex"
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

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-slate-200 bg-white text-navy transition-colors hover:bg-slate-50 lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200/80 bg-white px-4 py-4 shadow-lg lg:hidden">
            {user ? (
              <div className="space-y-3">
                <nav
                  aria-label="Mobile navigation"
                  className="grid grid-cols-2 gap-1.5"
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
                            ? 'bg-blue-50 text-primary ring-1 ring-blue-200'
                            : 'bg-surface text-slate-700 hover:text-navy',
                        ].join(' ')
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </nav>
                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <Link
                    to="/profile"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center gap-2"
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white">
                      {initials}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-navy">
                        {displayName}
                      </p>
                      <p className="text-[11px] text-muted">{displayRole}</p>
                    </div>
                  </Link>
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
                      className="rounded-control bg-surface px-3 py-2 text-xs font-semibold text-navy"
                    >
                      {item.label}
                    </a>
                  ))}
                </nav>
                <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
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

      <footer className="border-t border-navy/20 bg-[#0B132B] text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="grid gap-10 md:grid-cols-12">
            <div className="space-y-3 md:col-span-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/20">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-display text-base font-bold tracking-tight text-white">
                    BOOK MY SPACE
                  </p>
                  <p className="text-xs font-medium text-blue-300">
                    Find It. Book It. Use It.
                  </p>
                </div>
              </div>
              <p className="max-w-sm text-sm leading-relaxed text-slate-400">
                Smart campus discovery, Monday–Sunday IST scheduling,
                conflict-free booking guarantees, and transparent governance for
                classrooms, labs, and event venues.
              </p>
            </div>

            <div className="space-y-3 md:col-span-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Platform
              </h3>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link
                    to="/spaces"
                    className="transition-colors hover:text-white"
                  >
                    Explore Spaces
                  </Link>
                </li>
                <li>
                  <Link to="/map" className="transition-colors hover:text-white">
                    Interactive Campus Map
                  </Link>
                </li>
                <li>
                  <Link
                    to="/bookings"
                    className="transition-colors hover:text-white"
                  >
                    My Bookings
                  </Link>
                </li>
                <li>
                  <Link
                    to="/profile"
                    className="transition-colors hover:text-white"
                  >
                    Institutional Profile
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3 md:col-span-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Campus Operations
              </h3>
              <div className="space-y-2.5 rounded-card border border-white/10 bg-white/5 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Campus Timezone</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-white">
                    <Clock3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Asia/Kolkata (IST)
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Reservation Engine</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Supabase Live
                  </span>
                </div>
                {!user && (
                  <div className="flex items-center gap-2 border-t border-white/10 pt-2.5">
                    <Link to="/login" className="text-blue-300 hover:text-white">
                      Sign In →
                    </Link>
                    <span className="text-slate-600">·</span>
                    <Link to="/signup" className="text-blue-300 hover:text-white">
                      Create Student Account →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-slate-400 sm:flex-row">
            <span>
              © 2026 BOOK MY SPACE — Smart Campus Space Discovery &amp; Reservation
              System
            </span>
            <span>PostgreSQL RLS &amp; Hardened RPC Architecture</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
