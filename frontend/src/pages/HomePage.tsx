import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Cpu,
  FileCheck2,
  GraduationCap,
  Layers,
  Lightbulb,
  Lock,
  MapPin,
  Mic2,
  Music,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatedGroup } from '@/components/ui/AnimatedGroup';
import { Button, LoadingState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { CAMPUS_MAP_METADATA } from '@/data/campusMapConfig';
import {
  fetchAuthorityBookings,
  fetchMyBookings,
} from '@/services/bookingService';
import { fetchSpaces } from '@/services/spaceService';
import type { BookingRecord } from '@/types/booking';
import type { BroadCategoryName, CampusSpace } from '@/types/space';
import {
  formatCampusDate,
  formatCampusTimeRange,
  getCampusDateString,
  getTimeIntervalMs,
  isBookingUpcoming,
} from '@/utils/bookingAvailability';
import { isApprovalAuthorityRole } from '@/utils/bookingEligibility';
import { buildSpacesSearchPath } from '@/utils/spaceFilters';

interface SpaceCategoryCardConfig {
  title: BroadCategoryName;
  examples: string;
  icon: LucideIcon;
  iconBoxClass: string;
  badgeClass: string;
}

const spaceCategories: SpaceCategoryCardConfig[] = [
  {
    title: 'Academic',
    examples: 'Classrooms, Lecture Halls & Seminar Rooms',
    icon: GraduationCap,
    iconBoxClass: 'bg-blue-50 text-primary ring-blue-200/80',
    badgeClass: 'text-primary bg-blue-50',
  },
  {
    title: 'Study',
    examples: 'Library Zones, Reading Rooms & Group Discussion Rooms',
    icon: BookOpen,
    iconBoxClass: 'bg-emerald-50 text-success ring-emerald-200/80',
    badgeClass: 'text-success bg-emerald-50',
  },
  {
    title: 'Events',
    examples: 'Auditoriums, Conference Halls & Main Stages',
    icon: Mic2,
    iconBoxClass: 'bg-indigo-50 text-indigo-600 ring-indigo-200/80',
    badgeClass: 'text-indigo-700 bg-indigo-50',
  },
  {
    title: 'Activities',
    examples: 'Dance Rooms, Music Rooms & Club Activity Spaces',
    icon: Music,
    iconBoxClass: 'bg-amber-50 text-amber-700 ring-amber-200/80',
    badgeClass: 'text-amber-800 bg-amber-50',
  },
  {
    title: 'Technical',
    examples: 'Computer Labs, Electronics & Hardware Labs',
    icon: Cpu,
    iconBoxClass: 'bg-sky-50 text-sky-700 ring-sky-200/80',
    badgeClass: 'text-sky-700 bg-sky-50',
  },
  {
    title: 'Projects',
    examples: 'Innovation Studios & Project Development Bays',
    icon: Lightbulb,
    iconBoxClass: 'bg-violet-50 text-violet-700 ring-violet-200/80',
    badgeClass: 'text-violet-700 bg-violet-50',
  },
];

/**
 * Flagship SaaS Landing Page paired seamlessly with live authenticated workspace summaries.
 * Unauthenticated visitors experience the full product showcase and jump into Explore/Get Started;
 * authenticated users additionally see live Supabase counts and role-specific shortcuts.
 */
export function HomePage() {
  const navigate = useNavigate();
  const { user, session, profile, isLoading: isAuthLoading, isProfileLoading } =
    useAuth();
  const requestIdRef = useRef(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [spaces, setSpaces] = useState<CampusSpace[]>([]);
  const [myBookings, setMyBookings] = useState<BookingRecord[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<BookingRecord[]>([]);
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const reviewerAuthority = isApprovalAuthorityRole(profile?.role)
    ? profile.role
    : null;
  const isAdmin = reviewerAuthority === 'Admin';
  const todayCampusDate = formatCampusDate(getCampusDateString());

  const loadOverview = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (isAuthLoading || isProfileLoading) {
      return;
    }

    if (!session || !user) {
      setSpaces([]);
      setMyBookings([]);
      setPendingApprovals([]);
      setSummaryError(null);
      setIsSummaryLoading(false);
      return;
    }

    setIsSummaryLoading(true);
    setSummaryError(null);

    try {
      const [spacesData, ownBookingsData, queueData] = await Promise.all([
        fetchSpaces(),
        fetchMyBookings(user.id),
        reviewerAuthority
          ? fetchAuthorityBookings(reviewerAuthority)
          : Promise.resolve<BookingRecord[]>([]),
      ]);

      if (currentRequestId !== requestIdRef.current) return;

      setSpaces(spacesData);
      setMyBookings(ownBookingsData);
      setPendingApprovals(queueData);
    } catch (error) {
      if (currentRequestId !== requestIdRef.current) return;
      setSummaryError(
        error instanceof Error
          ? error.message
          : 'Unable to load live campus overview from Supabase.',
      );
    } finally {
      if (currentRequestId === requestIdRef.current) {
        setIsSummaryLoading(false);
      }
    }
  }, [isAuthLoading, isProfileLoading, session, user, reviewerAuthority]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const upcomingBookings = useMemo(
    () =>
      myBookings
        .filter((booking) => isBookingUpcoming(booking))
        .sort((a, b) => {
          const aStart =
            getTimeIntervalMs(a.bookingDate, a.startTime, a.endTime)?.startMs ??
            Number.MAX_SAFE_INTEGER;
          const bStart =
            getTimeIntervalMs(b.bookingDate, b.startTime, b.endTime)?.startMs ??
            Number.MAX_SAFE_INTEGER;
          return aStart - bStart;
        }),
    [myBookings],
  );

  const availableSpacesCount = useMemo(
    () => spaces.filter((space) => space.status === 'Available').length,
    [spaces],
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<BroadCategoryName, { total: number; available: number }> = {
      Academic: { total: 0, available: 0 },
      Study: { total: 0, available: 0 },
      Events: { total: 0, available: 0 },
      Activities: { total: 0, available: 0 },
      Technical: { total: 0, available: 0 },
      Projects: { total: 0, available: 0 },
    };

    for (const space of spaces) {
      const entry = counts[space.broadCategory];
      if (!entry) continue;
      entry.total += 1;
      if (space.status === 'Available') {
        entry.available += 1;
      }
    }

    return counts;
  }, [spaces]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigate(buildSpacesSearchPath({ query: searchQuery }));
  };

  const nextUpcoming = upcomingBookings[0] ?? null;

  return (
    <div className="w-full">
      {/* =====================================================================
          HERO SECTION — Dark Architectural Navy Canvas + Floating UI Mockup
         ===================================================================== */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#070D1F] via-navy to-[#1E3A8A] text-white">
        <div
          aria-hidden="true"
          className="bg-editorial-lines pointer-events-none absolute inset-0 opacity-75"
        />
        <div
          aria-hidden="true"
          className="animate-pulse-orb pointer-events-none absolute -top-28 -left-24 h-96 w-96 rounded-full bg-primary/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="animate-pulse-orb pointer-events-none absolute -right-24 bottom-0 h-[28rem] w-[28rem] rounded-full bg-indigo-500/20 blur-3xl"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            {/* Hero Left Copy & Primary Actions */}
            <div className="animate-fade-up space-y-6 lg:col-span-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-blue-400/35 bg-blue-500/15 px-3.5 py-1 text-caption font-semibold text-blue-200 backdrop-blur-xs">
                  <Sparkles className="h-3.5 w-3.5 text-blue-300" aria-hidden="true" />
                  Find It. Book It. Use It.
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/15 bg-white/8 px-3 py-1 text-[11px] font-medium text-slate-200">
                  <Clock3 className="h-3 w-3 text-blue-300" aria-hidden="true" />
                  {todayCampusDate} · IST
                </span>
              </div>

              <h1 className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[3.35rem] lg:leading-[1.08]">
                Campus spaces,{' '}
                <span className="bg-gradient-to-r from-blue-300 via-sky-200 to-white bg-clip-text text-transparent">
                  reserved with clarity.
                </span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Discover classrooms, laboratories, auditoriums, and study zones
                in real time. Inspect Monday–Sunday availability, prevent
                double-bookings, and navigate permissions in one unified platform.
              </p>

              {/* Prominent CTAs */}
              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link to="/spaces">
                  <Button
                    variant="primary"
                    size="lg"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                    className="h-12 px-6 text-sm shadow-lg shadow-blue-500/30"
                  >
                    Explore Spaces
                  </Button>
                </Link>
                <Link to={user ? '/bookings' : '/signup'}>
                  <Button
                    variant="outline"
                    size="lg"
                    className="h-12 border-white/25 bg-white/10 px-6 text-sm text-white backdrop-blur-xs hover:border-white/50 hover:bg-white/20"
                  >
                    {user ? 'Open My Bookings' : 'Get Started'}
                  </Button>
                </Link>
              </div>

              {/* Integrated Search Bar */}
              <form
                onSubmit={handleSearchSubmit}
                className="flex flex-col gap-2 rounded-2xl border border-white/15 bg-white/95 p-2 shadow-2xl sm:flex-row"
              >
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    aria-label="Search campus spaces"
                    placeholder="Search spaces, buildings, or facilities..."
                    className="h-11 w-full rounded-control border border-transparent bg-transparent pr-3 pl-10 text-body text-navy placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <Button type="submit" variant="secondary" size="md" className="h-11 shrink-0 px-5">
                  Search Directory
                </Button>
              </form>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-1 text-caption text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  PostgreSQL GiST conflict prevention
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-blue-300" aria-hidden="true" />
                  Role-based approvals &amp; signed letters
                </span>
              </div>
            </div>

            {/* Product principles, rather than fabricated sample bookings. */}
            <div className="relative lg:col-span-6">
              <div className="relative mx-auto max-w-lg rounded-3xl border border-white/20 bg-white/95 p-5 text-navy shadow-2xl backdrop-blur-md sm:p-7">
                <div className="flex items-center gap-2 text-caption font-semibold uppercase tracking-[0.16em] text-primary">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Built for campus operations
                </div>
                <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
                  One clear view of every reservation
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                  Find a space, review its schedule, and follow the right booking
                  path — without relying on stale room lists or paper registers.
                </p>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-primary">
                      <Calendar className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-navy">
                      Live weekly schedules
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      See availability in campus time, Monday through Sunday.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                      <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <p className="mt-3 text-sm font-bold text-navy">
                      Policy-aware requests
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      Direct bookings and approval workflows stay distinct.
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Schedule states
                  </span>
                  <span className="rounded-pill bg-green-50 px-2.5 py-1 text-[11px] font-semibold text-success">
                    Available
                  </span>
                  <span className="rounded-pill bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                    Pending
                  </span>
                  <span className="rounded-pill bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-danger">
                    Confirmed
                  </span>
                  <span className="rounded-pill bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-purple-800">
                    Maintenance
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          AUTHENTICATED LIVE CAMPUS WORKSPACE STRIP (Only when signed in)
         ===================================================================== */}
      {user && session && (
        <section
          aria-label="Live campus activity overview"
          className="border-b border-slate-200 bg-white py-10"
        >
          <div className="mx-auto max-w-7xl space-y-5 px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-caption font-bold uppercase tracking-wider text-primary">
                  Live Workspace
                </p>
                <h2 className="font-display text-2xl font-bold text-navy">
                  {isAdmin
                    ? 'Administrator Overview'
                    : reviewerAuthority
                      ? `${reviewerAuthority} Overview`
                      : `Welcome back, ${profile?.fullName?.split(' ')[0] ?? 'Campus Member'}`}
                </h2>
              </div>
              <p className="text-caption font-medium text-muted">
                Synced live with Supabase · {todayCampusDate}
              </p>
            </div>

            {summaryError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-body text-danger"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{summaryError}</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => void loadOverview()}
                >
                  Retry
                </Button>
              </div>
            )}

            {isSummaryLoading ? (
              <LoadingState
                size="sm"
                variant="skeleton"
                message="Loading your live campus overview..."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-3">
                {isAdmin ? (
                  <Link
                    to="/approvals"
                    className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-slate-200/90 bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-white hover:shadow-card-hover"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                          Pending Approvals
                        </p>
                        <p className="tabular-nums text-3xl font-bold text-navy">
                          {pendingApprovals.length}
                        </p>
                        <p className="text-caption text-slate-600">
                          {pendingApprovals.length === 0
                            ? 'All pending requests have been reviewed.'
                            : 'Reservations awaiting Admin review.'}
                        </p>
                      </div>
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                      <span>Open Approvals Queue</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                ) : (
                  <Link
                    to="/bookings"
                    className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-slate-200/90 bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-white hover:shadow-card-hover"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                          Upcoming Bookings
                        </p>
                        <p className="tabular-nums text-3xl font-bold text-navy">
                          {upcomingBookings.length}
                        </p>
                        <p className="truncate text-caption text-slate-600">
                          {nextUpcoming
                            ? `Next: ${nextUpcoming.spaceName} (${formatCampusTimeRange(nextUpcoming.startTime, nextUpcoming.endTime)})`
                            : 'No upcoming confirmed or pending reservations.'}
                        </p>
                      </div>
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary ring-1 ring-blue-200">
                        <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                      <span>Manage My Bookings</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                )}

                <Link
                  to={buildSpacesSearchPath({ availability: 'Available' })}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-slate-200/90 bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-white hover:shadow-card-hover"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                        Available Spaces
                      </p>
                      <p className="tabular-nums text-3xl font-bold text-navy">
                        {availableSpacesCount}
                        <span className="ml-1.5 text-body font-medium text-muted">
                          / {spaces.length}
                        </span>
                      </p>
                      <p className="text-caption text-slate-600">
                        Active campus spaces ready for reservation.
                      </p>
                    </div>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-success ring-1 ring-green-200">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                    <span>Browse Available Spaces</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>

                {isAdmin ? (
                  <Link
                    to="/admin"
                    className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-slate-200/90 bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-white hover:shadow-card-hover"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                          Admin Console
                        </p>
                        <p className="truncate text-lg font-bold text-navy">
                          Dashboard &amp; Spaces
                        </p>
                        <p className="text-caption text-slate-600">
                          Inspect utilization analytics and manage rooms.
                        </p>
                      </div>
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary ring-1 ring-blue-200">
                        <BarChart3 className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                      <span>Open Admin Dashboard</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                ) : reviewerAuthority ? (
                  <Link
                    to="/approvals"
                    className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-slate-200/90 bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-white hover:shadow-card-hover"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                          Assigned Pending Reviews
                        </p>
                        <p className="tabular-nums text-3xl font-bold text-navy">
                          {pendingApprovals.length}
                        </p>
                        <p className="text-caption text-slate-600">
                          Requests routed to {reviewerAuthority}.
                        </p>
                      </div>
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                      <span>Open Approvals Queue</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                ) : (
                  <Link
                    to="/profile"
                    className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-slate-200/90 bg-surface p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-white hover:shadow-card-hover"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                          Institutional Profile
                        </p>
                        <p className="truncate text-lg font-bold text-navy">
                          {profile?.fullName ?? user.email ?? 'Campus Account'}
                        </p>
                        <p className="truncate text-caption text-slate-600">
                          Role: <strong>{profile?.role ?? 'Student'}</strong>
                          {profile?.department ? ` · ${profile.department}` : ''}
                        </p>
                      </div>
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-200/70 text-navy ring-1 ring-slate-300">
                        <UserCheck className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                      <span>Manage Account Profile</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* =====================================================================
          SECTION 1 — HOW BOOK MY SPACE WORKS (3-Step Illustrated Flow)
         ===================================================================== */}
      <section
        id="how-it-works"
        className="bg-campus-grid bg-surface py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center rounded-pill border border-blue-200 bg-white px-3 py-1 text-caption font-semibold text-primary shadow-2xs">
              Simple 3-Step Reservation Flow
            </span>
            <h2 className="mt-3 font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
              From finding a room to confirmation in minutes
            </h2>
            <p className="mt-3 text-base text-slate-600">
              No spreadsheets, paper registers, or double-booking guesswork.
            </p>
          </div>

          <AnimatedGroup className="relative mt-12 grid gap-6 lg:grid-cols-3">
            {/* Step 1 */}
            <div className="relative rounded-panel border border-slate-200/90 bg-white p-6 shadow-card transition-all hover:-translate-y-1 hover:shadow-card-hover">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-primary">
                  STEP 01
                </span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-primary ring-1 ring-blue-100">
                  <Search className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-navy">
                Filter by Live IST Availability
              </h3>
              <p className="mt-2 text-body leading-relaxed text-slate-600">
                Search by capacity, category, facilities, and exact date/time
                window. Occupied rooms and maintenance blocks are excluded
                automatically.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-[11px] font-semibold text-slate-700">
                <span className="rounded-pill bg-blue-50 px-2.5 py-1 text-primary">Category</span>
                <span className="rounded-pill bg-blue-50 px-2.5 py-1 text-primary">Capacity</span>
                <span className="rounded-pill bg-blue-50 px-2.5 py-1 text-primary">Facilities</span>
              </div>
            </div>

            {/* Step 2 */}
            <div className="relative rounded-panel border border-slate-200/90 bg-white p-6 shadow-card transition-all hover:-translate-y-1 hover:shadow-card-hover">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-primary">
                  STEP 02
                </span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                  <Calendar className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-navy">
                Click a Slot &amp; Submit Request
              </h3>
              <p className="mt-2 text-body leading-relaxed text-slate-600">
                Pick any open slot on the Monday–Sunday weekly calendar—including
                overnight hours—and attach a signed PDF or image permission
                letter when required.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-[11px] font-semibold text-slate-700">
                <span className="rounded-pill bg-indigo-50 px-2.5 py-1 text-indigo-700">Weekly schedule</span>
                <span className="rounded-pill bg-indigo-50 px-2.5 py-1 text-indigo-700">Campus timezone</span>
              </div>
            </div>

            {/* Step 3 */}
            <div className="relative rounded-panel border border-slate-200/90 bg-white p-6 shadow-card transition-all hover:-translate-y-1 hover:shadow-card-hover">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-primary">
                  STEP 03
                </span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-success ring-1 ring-emerald-100">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-navy">
                Auto-Confirm or Authority Review
              </h3>
              <p className="mt-2 text-body leading-relaxed text-slate-600">
                Direct rooms confirm instantly; governed venues route to the
                appropriate authority/admin with instant notification updates
                and audit history.
              </p>
              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-[11px] font-semibold text-slate-700">
                <span className="rounded-pill bg-emerald-50 px-2.5 py-1 text-emerald-800">Direct booking</span>
                <span className="rounded-pill bg-emerald-50 px-2.5 py-1 text-emerald-800">Authority review</span>
              </div>
            </div>
          </AnimatedGroup>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2 — EXPLORE CAMPUS SPACES (Category Showcase)
         ===================================================================== */}
      <section id="categories" className="border-y border-slate-200 bg-white py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <span className="text-caption font-bold uppercase tracking-wider text-primary">
                Campus Directory
              </span>
              <h2 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
                Spaces designed for every academic &amp; student need
              </h2>
            </div>
            <Link to="/spaces" className="shrink-0">
              <Button
                variant="outline"
                size="md"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Browse All Categories
              </Button>
            </Link>
          </div>

          <AnimatedGroup className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {spaceCategories.map(
              ({ title, examples, icon: Icon, iconBoxClass, badgeClass }) => {
                const stats = categoryCounts[title];
                const hasLiveCounts = Boolean(user && spaces.length > 0);
                const pct =
                  hasLiveCounts && stats.total > 0
                    ? Math.round((stats.available / stats.total) * 100)
                    : 0;

                return (
                  <Link
                    key={title}
                    to={buildSpacesSearchPath({ broadCategory: title })}
                    className="group flex flex-col justify-between rounded-panel border border-slate-200/90 bg-surface/65 p-6 transition-all hover:-translate-y-1 hover:border-primary/40 hover:bg-white hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <span
                        className={[
                          'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ring-1 transition-transform group-hover:scale-105',
                          iconBoxClass,
                        ].join(' ')}
                      >
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <span
                        className={[
                          'inline-flex items-center gap-1 rounded-pill px-2.5 py-0.5 text-[11px] font-semibold',
                          badgeClass,
                        ].join(' ')}
                      >
                        Explore
                        <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>

                    <div className="mt-5 space-y-1.5">
                      <h3 className="font-display text-xl font-bold text-navy group-hover:text-primary">
                        {title}
                      </h3>
                      <p className="text-body leading-relaxed text-slate-600">
                        {examples}
                      </p>
                    </div>

                    {hasLiveCounts && (
                      <div className="mt-5 space-y-1.5 border-t border-slate-200/70 pt-3.5">
                        <div className="flex items-center justify-between text-caption">
                          <span className="tabular-nums font-medium text-muted">
                            {stats.total}{' '}
                            {stats.total === 1 ? 'space' : 'spaces'}
                          </span>
                          <span className="tabular-nums font-semibold text-success">
                            {stats.available} available now
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
                          <div
                            className="h-full rounded-full bg-success"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </Link>
                );
              },
            )}
          </AnimatedGroup>
        </div>
      </section>

      {/* =====================================================================
          SECTION 3 — WHY BOOK MY SPACE (Editorial Bento Grid)
         ===================================================================== */}
      <section id="features" className="bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="text-caption font-bold uppercase tracking-wider text-primary">
              Built for Institutional Scale
            </span>
            <h2 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
              Engineered for reliability, privacy &amp; speed
            </h2>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-12">
            {/* Large Wide Dark Bento Tile */}
            <div className="relative overflow-hidden rounded-panel bg-gradient-to-br from-[#0B132B] via-navy to-[#1E3A8A] p-7 text-white shadow-card-hover sm:p-8 lg:col-span-7">
              <div className="relative z-10 flex h-full flex-col justify-between gap-6">
                <div className="space-y-3">
                  <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-white/10 px-3 py-1 text-caption font-semibold text-blue-200">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Database-Enforced Integrity
                  </span>
                  <h3 className="font-display text-2xl font-bold tracking-tight">
                    Zero Double-Booking Guarantees
                  </h3>
                  <p className="max-w-xl text-body leading-relaxed text-blue-100/90">
                    Half-open PostgreSQL <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs">tsrange</code> intervals,
                    GiST exclusion constraints, and row-level locks prevent overlapping
                    reservations and maintenance conflicts—even across overnight midnight
                    rollovers.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 border-t border-white/15 pt-5 text-caption">
                  <div className="rounded-lg bg-white/10 p-3">
                    <p className="font-mono font-bold text-emerald-300">[start, end)</p>
                    <p className="mt-0.5 text-blue-100">Adjacent slots allowed</p>
                  </div>
                  <div className="rounded-lg bg-white/10 p-3">
                    <p className="font-mono font-bold text-blue-200">FOR SHARE</p>
                    <p className="mt-0.5 text-blue-100">Serialized RPC writes</p>
                  </div>
                  <div className="rounded-lg bg-white/10 p-3">
                    <p className="font-mono font-bold text-amber-300">+1 Day IST</p>
                    <p className="mt-0.5 text-blue-100">Overnight ready</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Tall Bento Tile — Permission Letters & Governance */}
            <div className="flex flex-col justify-between rounded-panel border border-slate-200/90 bg-white p-7 shadow-card sm:p-8 lg:col-span-5">
              <div className="space-y-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                  <FileCheck2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="font-display text-xl font-bold text-navy">
                  Private Permission Letters &amp; Role Routing
                </h3>
                <p className="text-body leading-relaxed text-slate-600">
                  Upload PDF, JPG, or PNG letters verified by magic-byte inspection
                  into a private Storage bucket. Reviewers access documents exclusively
                  through short-lived signed URLs.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-[11px] font-semibold text-navy">
                <span className="rounded-pill bg-surface px-2.5 py-1 ring-1 ring-border">
                  HOD
                </span>
                <span className="rounded-pill bg-surface px-2.5 py-1 ring-1 ring-border">
                  Principal / Registrar
                </span>
                <span className="rounded-pill bg-surface px-2.5 py-1 ring-1 ring-border">
                  Librarian
                </span>
                <span className="rounded-pill bg-surface px-2.5 py-1 ring-1 ring-border">
                  Central Admin
                </span>
              </div>
            </div>

            {/* Bottom Left Bento Tile — Alternatives & Guardrails */}
            <div className="rounded-panel border border-slate-200/90 bg-white p-6 shadow-card lg:col-span-6">
              <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary ring-1 ring-blue-100">
                  <Layers className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-navy">
                    Smart Live Alternative Recommendations
                  </h3>
                  <p className="text-body leading-relaxed text-slate-600">
                    When your preferred space is occupied or under maintenance, BOOK MY
                    SPACE checks live availability across similar rooms while honoring
                    capacity and essential facility requirements.
                  </p>
                </div>
              </div>
            </div>

            {/* Bottom Right Bento Tile — IST & Notifications */}
            <div className="rounded-panel border border-slate-200/90 bg-white p-6 shadow-card lg:col-span-6">
              <div className="flex items-start gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-success ring-1 ring-emerald-200">
                  <Clock3 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-bold text-navy">
                    Unified Asia/Kolkata (IST) &amp; Notifications
                  </h3>
                  <p className="text-body leading-relaxed text-slate-600">
                    Every calendar boundary, past-slot guard, and approval decision runs
                    on campus IST time with instant in-app booking notifications and Book
                    Again history reuse.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 4 — SMART AVAILABILITY CALENDAR DEMONSTRATION
         ===================================================================== */}
      <section
        id="availability"
        className="border-y border-slate-200 bg-white py-16 sm:py-24"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-5">
            <span className="text-caption font-bold uppercase tracking-wider text-primary">
              Smart Availability
            </span>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
              See every open hour across Monday–Sunday at a glance
            </h2>
            <p className="text-base leading-relaxed text-slate-600">
              Every space details page streams a privacy-safe multi-day schedule
              directly from Supabase. Confirmed bookings, pending holds, and
              scheduled maintenance windows appear distinctly without leaking
              student identities.
            </p>
            <ul className="space-y-3 text-body text-navy">
              <li className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-success" />
                <span>Click any future open cell to prefill the booking form</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                <span>Pending approval holds clearly separated from confirmed slots</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-purple-600" />
                <span>Maintenance reasons shown cleanly to explain unavailable hours</span>
              </li>
            </ul>
            <div className="pt-2">
              <Link to="/spaces">
                <Button
                  variant="primary"
                  size="md"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Check Live Space Schedules
                </Button>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-panel border border-slate-200 bg-surface p-5 shadow-card-hover sm:p-7">
              <div className="flex items-start gap-3 border-b border-slate-200 pb-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-primary">
                  <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-primary">
                    Availability at a glance
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-navy">
                    Clear statuses. Confident decisions.
                  </p>
                  <p className="mt-1 text-caption leading-relaxed text-slate-600">
                    The live space schedule distinguishes each reservation and
                    maintenance state without exposing student details.
                  </p>
                </div>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-white p-4">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-success" />
                  <span className="text-sm font-semibold text-navy">Available</span>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white p-4">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="text-sm font-semibold text-navy">Pending approval</span>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-red-200 bg-white p-4">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger" />
                  <span className="text-sm font-semibold text-navy">Confirmed</span>
                </div>
                <div className="flex items-center gap-3 rounded-xl border border-purple-200 bg-white p-4">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-purple-600" />
                  <span className="text-sm font-semibold text-navy">Scheduled maintenance</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 5 — CAMPUS DISCOVERY MAP PREVIEW
         ===================================================================== */}
      <section id="campus-map" className="bg-surface py-16 sm:py-24">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12">
          {/* Verified campus location only; no unverified building pins are implied. */}
          <div className="order-2 lg:order-1 lg:col-span-7">
            <div className="relative overflow-hidden rounded-panel border border-navy/20 bg-gradient-to-br from-[#0F172A] via-navy to-[#1E3A8A] p-6 text-white shadow-card-hover sm:p-8">
              <div className="bg-editorial-lines pointer-events-none absolute inset-0 opacity-70" />

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-white/10 px-3 py-1 text-caption font-semibold text-blue-100">
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Verified campus location
                </span>
                <span className="rounded-pill border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-200">
                  Esri Satellite + Leaflet
                </span>
              </div>

              <div className="relative z-10 mt-6 overflow-hidden rounded-2xl border border-white/15 bg-white/5 px-5 py-10 text-center backdrop-blur-xs sm:px-8 sm:py-14">
                <div
                  aria-hidden="true"
                  className="bg-campus-grid pointer-events-none absolute inset-0 opacity-30"
                />
                <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-emerald-300 ring-1 ring-white/20">
                  <MapPin className="h-8 w-8" aria-hidden="true" />
                </div>
                <h3 className="relative mt-4 font-display text-xl font-bold text-white">
                  {CAMPUS_MAP_METADATA.institutionName}
                </h3>
                <p className="relative mt-1 text-sm text-blue-100/85">
                  {CAMPUS_MAP_METADATA.address}
                </p>
                <p className="relative mx-auto mt-5 max-w-lg border-t border-white/15 pt-4 text-xs leading-relaxed text-blue-100/75">
                  Building markers are shown only when their locations have
                  been verified.
                </p>
              </div>
            </div>
          </div>

          <div className="order-1 space-y-5 lg:order-2 lg:col-span-5">
            <span className="text-caption font-bold uppercase tracking-wider text-primary">
              Campus Discovery
            </span>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-navy sm:text-4xl">
              Navigate buildings, floors &amp; rooms effortlessly
            </h2>
            <p className="text-base leading-relaxed text-slate-600">
              Explore campus buildings on an interactive Leaflet satellite map,
              inspect floor-by-floor space directories, check live availability
              counts per wing, and launch bookings directly from any room marker.
            </p>
            <Link to="/map" className="inline-block pt-1">
              <Button
                variant="secondary"
                size="lg"
                leftIcon={<MapPin className="h-4 w-4" />}
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Open Interactive Campus Map
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 6 — FINAL CALL TO ACTION BANNER
         ===================================================================== */}
      <section className="px-4 pb-16 sm:px-6 sm:pb-24">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-panel bg-gradient-to-r from-[#0B132B] via-navy to-primary px-6 py-12 text-center text-white shadow-card-hover sm:px-12 sm:py-16">
          <div
            aria-hidden="true"
            className="bg-editorial-lines pointer-events-none absolute inset-0 opacity-50"
          />
          <div className="relative z-10 mx-auto max-w-2xl space-y-5">
            <p className="text-caption font-bold uppercase tracking-widest text-blue-200">
              BOOK MY SPACE · Find It. Book It. Use It.
            </p>
            <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              Ready to book your next campus space?
            </h2>
            <p className="text-base leading-relaxed text-blue-100/90">
              Explore live availability across classrooms, labs, and event halls,
              or sign in to track reservations and approvals.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
              <Link to="/spaces">
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 border-white bg-white px-7 text-navy hover:bg-blue-50"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Explore Spaces
                </Button>
              </Link>
              <Link to={user ? '/bookings' : '/signup'}>
                <Button
                  variant="outline"
                  size="lg"
                  className="h-12 border-white/30 bg-white/10 px-7 text-white hover:border-white/60 hover:bg-white/20"
                >
                  {user ? 'View My Bookings' : 'Get Started Free'}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
