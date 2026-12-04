import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck2,
  Clock3,
  Cpu,
  GraduationCap,
  Lightbulb,
  MapPin,
  Mic2,
  Music,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, LoadingState } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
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
  accentClass: string;
}

const spaceCategories: SpaceCategoryCardConfig[] = [
  {
    title: 'Academic',
    examples: 'Classrooms, Lecture Halls, Seminar Rooms',
    icon: GraduationCap,
    accentClass: 'bg-blue-50 text-primary ring-blue-200/80',
  },
  {
    title: 'Study',
    examples: 'Library Zones, Reading Rooms, Discussion Rooms',
    icon: BookOpen,
    accentClass: 'bg-emerald-50 text-success ring-emerald-200/80',
  },
  {
    title: 'Events',
    examples: 'Auditoriums, Conference Halls',
    icon: Mic2,
    accentClass: 'bg-indigo-50 text-indigo-600 ring-indigo-200/80',
  },
  {
    title: 'Activities',
    examples: 'Dance Rooms, Music Rooms, Club Spaces',
    icon: Music,
    accentClass: 'bg-amber-50 text-amber-700 ring-amber-200/80',
  },
  {
    title: 'Technical',
    examples: 'Computer Labs, Electronics Labs',
    icon: Cpu,
    accentClass: 'bg-sky-50 text-sky-700 ring-sky-200/80',
  },
  {
    title: 'Projects',
    examples: 'Innovation Rooms, Project Development Spaces',
    icon: Lightbulb,
    accentClass: 'bg-violet-50 text-violet-700 ring-violet-200/80',
  },
];

/**
 * Authenticated campus discovery landing view backed by live Supabase spaces,
 * bookings, and role-aware approval summaries.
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
  const [isSummaryLoading, setIsSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const reviewerAuthority = isApprovalAuthorityRole(profile?.role)
    ? profile.role
    : null;
  const isAdmin = reviewerAuthority === 'Admin';
  const todayCampusDate = formatCampusDate(getCampusDateString());

  const loadOverview = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;

    if (isAuthLoading || isProfileLoading) {
      setIsSummaryLoading(true);
      setSummaryError(null);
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
    <div className="space-y-8 sm:space-y-10">
      {/* Hero & Live Discovery Search */}
      <section className="relative overflow-hidden rounded-panel border border-navy/20 bg-gradient-to-br from-navy via-[#1E3A8A] to-[#1D4ED8] p-6 text-white shadow-card-hover sm:p-10">
        {/* Lightweight Decorative Campus Architectural SVG */}
        <svg
          aria-hidden="true"
          viewBox="0 0 360 240"
          className="pointer-events-none absolute -right-10 -bottom-8 hidden h-64 w-96 opacity-15 lg:block"
          fill="none"
        >
          <rect
            x="24"
            y="36"
            width="120"
            height="168"
            rx="14"
            stroke="currentColor"
            strokeWidth="2"
          />
          <rect
            x="164"
            y="64"
            width="160"
            height="140"
            rx="14"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M52 72h64M52 104h64M52 136h40M194 96h100M194 128h72M194 160h52"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="292" cy="160" r="18" stroke="currentColor" strokeWidth="2" />
          <circle cx="292" cy="160" r="5" fill="currentColor" />
        </svg>

        <div className="relative z-10 grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center rounded-pill border border-white/25 bg-white/12 px-3 py-1 text-caption font-semibold text-blue-100 backdrop-blur-xs">
                Smart Campus Space Discovery &amp; Reservation System
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-medium text-blue-100">
                <Clock3 className="h-3 w-3" aria-hidden="true" />
                {todayCampusDate} · IST
              </span>
            </div>

            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.5rem] lg:leading-tight">
              Find It. Book It. Use It.
            </h1>

            <p className="max-w-2xl text-body leading-relaxed text-blue-100/90 sm:text-base">
              Centralized discovery and conflict-free reservations for campus
              classrooms, laboratories, auditoriums, study zones, and activity
              spaces.
            </p>

            <form
              onSubmit={handleSearchSubmit}
              className="mt-2 flex flex-col gap-2.5 rounded-xl bg-white/95 p-2 shadow-lg ring-1 ring-white/30 sm:flex-row"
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
                  placeholder="Search by room name, building, or code (e.g. Lab, CCC-001, Block A)..."
                  className="h-11 w-full rounded-control border border-transparent bg-transparent pr-4 pl-10 text-body text-navy placeholder:text-muted focus:border-primary/40 focus:bg-white focus:outline-none"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="shrink-0 shadow-sm"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Search Spaces
              </Button>
            </form>
          </div>

          <div className="flex flex-wrap gap-2 lg:col-span-4 lg:flex-col lg:items-end">
            <Link to="/spaces" className="inline-flex">
              <span className="inline-flex items-center gap-2 rounded-pill border border-white/25 bg-white/12 px-3.5 py-1.5 text-caption font-semibold text-white transition-colors hover:bg-white/20">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Explore All Spaces
              </span>
            </Link>
            <Link to="/map" className="inline-flex">
              <span className="inline-flex items-center gap-2 rounded-pill border border-white/25 bg-white/12 px-3.5 py-1.5 text-caption font-semibold text-white transition-colors hover:bg-white/20">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Interactive Campus Map
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Role-Aware Live Summary Cards */}
      <section aria-label="Campus activity overview" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-section-title font-semibold text-navy">
              {isAdmin
                ? 'Administrator Overview'
                : reviewerAuthority
                  ? `${reviewerAuthority} Overview`
                  : 'Your Campus Overview'}
            </h2>
            <p className="text-body text-muted">
              Live reservation and availability counts synced from Supabase.
            </p>
          </div>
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
            message="Loading live campus overview..."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {isAdmin ? (
              <Link
                to="/approvals"
                className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover"
              >
                <div className="absolute inset-x-0 top-0 h-0.5 bg-warning" aria-hidden="true" />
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
                        : 'Pending reservations awaiting Admin verification.'}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                  <span>Open Approvals Queue</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            ) : (
              <Link
                to="/bookings"
                className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover"
              >
                <div className="absolute inset-x-0 top-0 h-0.5 bg-primary" aria-hidden="true" />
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
                        ? `Next: ${nextUpcoming.spaceName} · ${formatCampusDate(nextUpcoming.bookingDate)} (${formatCampusTimeRange(nextUpcoming.startTime, nextUpcoming.endTime)})`
                        : 'No upcoming confirmed or pending reservations.'}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary ring-1 ring-blue-200/70">
                    <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                  <span>Manage My Bookings</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            )}

            <Link
              to={buildSpacesSearchPath({ availability: 'Available' })}
              className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover"
            >
              <div className="absolute inset-x-0 top-0 h-0.5 bg-success" aria-hidden="true" />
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
                    Active campus spaces currently open for reservation.
                  </p>
                </div>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-success ring-1 ring-green-200">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                <span>Browse Available Spaces</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>

            {isAdmin ? (
              <Link
                to="/admin"
                className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover"
              >
                <div className="absolute inset-x-0 top-0 h-0.5 bg-navy" aria-hidden="true" />
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                      Admin Console
                    </p>
                    <p className="truncate text-lg font-bold text-navy">
                      Dashboard &amp; Spaces
                    </p>
                    <p className="text-caption text-slate-600">
                      View utilization metrics and manage campus spaces.
                    </p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-primary ring-1 ring-blue-200/70">
                    <BarChart3 className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                  <span>Open Admin Dashboard</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            ) : reviewerAuthority ? (
              <Link
                to="/approvals"
                className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover"
              >
                <div className="absolute inset-x-0 top-0 h-0.5 bg-warning" aria-hidden="true" />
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
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            ) : (
              <Link
                to="/profile"
                className="group relative flex flex-col justify-between overflow-hidden rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover"
              >
                <div className="absolute inset-x-0 top-0 h-0.5 bg-navy" aria-hidden="true" />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                      Institutional Profile
                    </p>
                    <p className="truncate text-lg font-bold text-navy">
                      {profile?.fullName ?? user?.email ?? 'Campus Account'}
                    </p>
                    <p className="truncate text-caption text-slate-600">
                      Role: <strong>{profile?.role ?? 'Student'}</strong>
                      {profile?.department ? ` · ${profile.department}` : ''}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-navy ring-1 ring-slate-200">
                    <UserCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-caption font-semibold text-primary group-hover:underline">
                  <span>Manage Account Profile</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </Link>
            )}
          </div>
        )}
      </section>

      {/* Clickable Space Categories */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-section-title font-semibold text-navy">
              Supported Campus Space Categories
            </h2>
            <p className="text-body text-muted">
              Select any category to explore matching campus spaces and live
              availability.
            </p>
          </div>
          <Link
            to="/spaces"
            className="inline-flex items-center gap-1 text-caption font-semibold text-primary hover:underline"
          >
            <span>View Full Directory</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {spaceCategories.map(({ title, examples, icon: Icon, accentClass }) => {
            const categoryStats = categoryCounts[title];
            const ratioPct =
              categoryStats.total > 0
                ? Math.round((categoryStats.available / categoryStats.total) * 100)
                : 0;

            return (
              <Link
                key={title}
                to={buildSpacesSearchPath({ broadCategory: title })}
                className="group flex flex-col justify-between rounded-card border border-border bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5">
                    <span
                      className={[
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1',
                        accentClass,
                      ].join(' ')}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-card-title font-semibold text-navy transition-colors group-hover:text-primary">
                        {title}
                      </h3>
                      <p className="mt-0.5 text-caption leading-relaxed text-muted">
                        {examples}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                    aria-hidden="true"
                  />
                </div>

                {!isSummaryLoading && spaces.length > 0 && (
                  <div className="mt-4 space-y-1.5 border-t border-border/70 pt-3">
                    <div className="flex items-center justify-between text-caption">
                      <span className="tabular-nums font-medium text-slate-600">
                        {categoryStats.total}{' '}
                        {categoryStats.total === 1 ? 'space' : 'spaces'}
                      </span>
                      <span className="tabular-nums font-semibold text-success">
                        {categoryStats.available} available
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-success/80 transition-all"
                        style={{ width: `${ratioPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
