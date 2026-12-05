import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarCheck2,
  Clock3,
  Cpu,
  GraduationCap,
  History,
  Lightbulb,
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
import { SpaceCard } from '@/components/common/SpaceCard';
import { AnimatedGroup } from '@/components/ui/AnimatedGroup';
import { Button, LoadingState, StatusBadge } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  fetchAuthorityBookings,
  fetchMyBookings,
} from '@/services/bookingService';
import { fetchSpaces } from '@/services/spaceService';
import type { BookingRecord } from '@/types/booking';
import type { BroadCategoryName, CampusSpace } from '@/types/space';
import {
  SLOT_DURATION_PRESETS,
  computeEndTimeForDuration,
  formatCampusDate,
  formatCampusTimeRange,
  getCampusDateString,
  getTimeIntervalMs,
  isBookingUpcoming,
  isValidCommittedCampusDate,
} from '@/utils/bookingAvailability';
import { isApprovalAuthorityRole } from '@/utils/bookingEligibility';
import { buildSpacesSearchPath } from '@/utils/spaceFilters';

interface SpaceCategoryCardConfig {
  title: BroadCategoryName;
  examples: string;
  icon: LucideIcon;
  iconBoxClass: string;
}

const spaceCategories: SpaceCategoryCardConfig[] = [
  {
    title: 'Academic',
    examples: 'Classrooms, Lecture Halls & Seminar Rooms',
    icon: GraduationCap,
    iconBoxClass: 'bg-cyan-400/12 text-cyan-300 ring-cyan-400/25',
  },
  {
    title: 'Study',
    examples: 'Library Zones, Reading Rooms & Study Pods',
    icon: BookOpen,
    iconBoxClass: 'bg-emerald-400/12 text-emerald-300 ring-emerald-400/25',
  },
  {
    title: 'Events',
    examples: 'Auditoriums & Main Seminar Halls',
    icon: Mic2,
    iconBoxClass: 'bg-violet-500/15 text-violet-300 ring-violet-400/25',
  },
  {
    title: 'Activities',
    examples: 'Dance, Music & Club Activity Rooms',
    icon: Music,
    iconBoxClass: 'bg-amber-400/12 text-amber-300 ring-amber-400/25',
  },
  {
    title: 'Technical',
    examples: 'Computer, Hardware & Electronics Labs',
    icon: Cpu,
    iconBoxClass: 'bg-cyan-400/12 text-cyan-300 ring-cyan-400/25',
  },
  {
    title: 'Projects',
    examples: 'Innovation Studios & Project Labs',
    icon: Lightbulb,
    iconBoxClass: 'bg-violet-500/15 text-violet-300 ring-violet-400/25',
  },
];

const PURPOSE_OPTIONS = [
  'Academic Lecture',
  'Group Study',
  'Project Discussion',
  'Workshop',
  'Seminar',
  'Departmental Meeting',
  'Club Activity',
  'Cultural Activity',
] as const;

const FACILITY_QUICK_OPTIONS = [
  'Projector',
  'Wi-Fi',
  'Air Conditioning',
  'Whiteboard',
  'Computers',
  'Audio System',
] as const;

const SHOWCASE_PREVIEW_SPACES: CampusSpace[] = [
  {
    id: 'showcase-auditorium',
    name: 'Main Campus Auditorium',
    code: 'AUD-101',
    category: 'Auditorium',
    broadCategory: 'Events',
    building: 'Academic Block',
    floor: '2nd Floor',
    capacity: 220,
    facilities: ['Audio System', 'Projector', 'Air Conditioning', 'Wi-Fi'],
    status: 'Available',
    description: 'Large institutional venue for seminars and campus events.',
    permittedActivities: ['Seminar', 'Workshop', 'Cultural Activity'],
  },
  {
    id: 'showcase-lab',
    name: 'Central Computing Lab',
    code: 'CCC-001',
    category: 'Laboratories',
    broadCategory: 'Technical',
    building: 'Technology Wing',
    floor: '1st Floor',
    capacity: 60,
    facilities: ['Computers', 'Projector', 'Wi-Fi', 'Air Conditioning'],
    status: 'Available',
    description: 'High-workstation technical laboratory for coding and workshops.',
    permittedActivities: ['Workshop', 'Academic Lecture', 'Project Discussion'],
  },
  {
    id: 'showcase-study',
    name: 'Quiet Study Lounge',
    code: 'LIB-204',
    category: 'Library & Reading Rooms',
    broadCategory: 'Study',
    building: 'Central Library',
    floor: '2nd Floor',
    capacity: 18,
    facilities: ['Wi-Fi', 'Whiteboard', 'Air Conditioning'],
    status: 'Available',
    description: 'Focused collaborative room for project reviews and study.',
    permittedActivities: ['Group Study', 'Project Discussion'],
  },
];

/**
 * Quiet-futuristic Smart Campus Discovery & Reservation Dashboard.
 * Combines a multi-filter discovery console, real-time availability cards,
 * campus map preview, upcoming reservations, and booking history.
 */
export function HomePage() {
  const navigate = useNavigate();
  const { user, session, profile, isLoading: isAuthLoading, isProfileLoading } =
    useAuth();
  const requestIdRef = useRef(0);

  const todayDateStr = getCampusDateString();
  const todayCampusDate = formatCampusDate(todayDateStr);

  // Command search + multi-filter bar state
  const [searchQuery, setSearchQuery] = useState('');
  const [purposeFilter, setPurposeFilter] = useState('');
  const [slotDateInput, setSlotDateInput] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [startTimeInput, setStartTimeInput] = useState('10:00');
  const [minCapacity, setMinCapacity] = useState('0');
  const [facilityFilter, setFacilityFilter] = useState('');
  const [buildingFilter, setBuildingFilter] = useState('');

  // Live workspace data
  const [spaces, setSpaces] = useState<CampusSpace[]>([]);
  const [myBookings, setMyBookings] = useState<BookingRecord[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<BookingRecord[]>([]);
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const reviewerAuthority = isApprovalAuthorityRole(profile?.role)
    ? profile.role
    : null;
  const isAdmin = reviewerAuthority === 'Admin';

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

  const pastOrClosedBookings = useMemo(() => {
    const upcomingIds = new Set(upcomingBookings.map((b) => b.id));
    return myBookings
      .filter((booking) => !upcomingIds.has(booking.id))
      .slice(0, 4);
  }, [myBookings, upcomingBookings]);

  const availableSpaces = useMemo(
    () => spaces.filter((space) => space.status === 'Available'),
    [spaces],
  );

  const buildingOptions = useMemo(() => {
    if (spaces.length === 0) {
      return ['Academic Block', 'Technology Wing', 'Central Library'];
    }
    return Array.from(new Set(spaces.map((s) => s.building))).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [spaces]);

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
    const validDate = isValidCommittedCampusDate(slotDateInput)
      ? slotDateInput
      : '';
    const computedEnd =
      validDate && startTimeInput
        ? computeEndTimeForDuration(startTimeInput, Number(durationMinutes))
        : null;

    navigate(
      buildSpacesSearchPath({
        query: searchQuery,
        purpose: purposeFilter,
        building: buildingFilter,
        minCapacity: Number(minCapacity) || 0,
        facilities: facilityFilter ? [facilityFilter] : [],
        slotDate: validDate,
        slotStartTime: validDate && computedEnd ? startTimeInput : '',
        slotEndTime: validDate && computedEnd ? computedEnd : '',
      }),
    );
  };

  const displayedSpaces =
    user && spaces.length > 0
      ? (availableSpaces.length > 0 ? availableSpaces : spaces).slice(0, 3)
      : SHOWCASE_PREVIEW_SPACES;

  return (
    <div className="bg-campus-grid w-full">
      {/* =====================================================================
          HERO & MULTI-FILTER DISCOVERY CONSOLE
         ===================================================================== */}
      <section
        id="discover-console"
        className="border-b border-white/[0.08] bg-gradient-to-b from-[#091227] via-[#070E20] to-[#060B18]"
      >
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
          <div className="animate-fade-up flex flex-col gap-8">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div className="max-w-3xl space-y-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Find It. Book It. Use It.
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/10 bg-[#0D1526] px-3 py-1 text-[11px] font-medium text-slate-300">
                    <Clock3 className="h-3 w-3 text-cyan-400" aria-hidden="true" />
                    {todayCampusDate} · Asia/Kolkata (IST)
                  </span>
                </div>

                <h1 className="font-display text-3xl font-extrabold tracking-tight text-slate-50 sm:text-5xl sm:leading-[1.1]">
                  Smart campus space discovery,{' '}
                  <span className="text-cyan-300">without scheduling friction.</span>
                </h1>

                <p className="max-w-2xl text-body leading-relaxed text-slate-300 sm:text-base">
                  Search available classrooms, laboratories, seminar halls,
                  auditoriums, and quiet study rooms across campus—backed by
                  real-time IST conflict prevention.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link to="/spaces">
                  <Button
                    variant="primary"
                    size="lg"
                    rightIcon={<ArrowRight className="h-4 w-4" />}
                  >
                    Explore Spaces
                  </Button>
                </Link>
                {!user ? (
                  <Link to="/signup">
                    <Button variant="outline" size="lg">
                      Get Started
                    </Button>
                  </Link>
                ) : (
                  <Link to="/bookings">
                    <Button variant="outline" size="lg">
                      My Reservations
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            {/* Large Search & Multi-Filter Command Panel */}
            <form
              onSubmit={handleSearchSubmit}
              aria-label="Campus space quick discovery filters"
              className="glass-surface space-y-4 rounded-panel border border-white/[0.1] p-4 shadow-card sm:p-6"
            >
              <div className="flex flex-col gap-3 lg:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-cyan-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    aria-label="Search campus spaces"
                    placeholder="Search by room name, code (e.g. CCC-001), or building..."
                    className="h-12 w-full rounded-control border border-white/12 bg-[#080F20] pr-4 pl-11 text-body text-slate-100 placeholder:text-slate-400 focus:border-cyan-400/60 focus:outline-none focus:ring-2 focus:ring-cyan-400/20"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="h-12 shrink-0 px-7"
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Find Available Spaces
                </Button>
              </div>

              <div className="grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-2 lg:grid-cols-6">
                <div>
                  <label
                    htmlFor="home-purpose"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Purpose
                  </label>
                  <select
                    id="home-purpose"
                    value={purposeFilter}
                    onChange={(event) => setPurposeFilter(event.target.value)}
                    className="h-10 w-full rounded-control border border-white/10 bg-[#080F20] px-2.5 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  >
                    <option value="">Any purpose</option>
                    {PURPOSE_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="home-date"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Date (IST)
                  </label>
                  <input
                    id="home-date"
                    type="date"
                    min={todayDateStr}
                    value={slotDateInput}
                    onChange={(event) => setSlotDateInput(event.target.value)}
                    className="h-10 w-full rounded-control border border-white/10 bg-[#080F20] px-2.5 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="home-duration"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Duration ({startTimeInput})
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      aria-label="Start time"
                      type="time"
                      value={startTimeInput}
                      onChange={(event) => setStartTimeInput(event.target.value)}
                      className="h-10 w-1/2 rounded-control border border-white/10 bg-[#080F20] px-2 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                    />
                    <select
                      id="home-duration"
                      value={durationMinutes}
                      onChange={(event) => setDurationMinutes(event.target.value)}
                      className="h-10 w-1/2 rounded-control border border-white/10 bg-[#080F20] px-2 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                    >
                      {SLOT_DURATION_PRESETS.map((preset) => (
                        <option key={preset.minutes} value={String(preset.minutes)}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="home-capacity"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Capacity
                  </label>
                  <select
                    id="home-capacity"
                    value={minCapacity}
                    onChange={(event) => setMinCapacity(event.target.value)}
                    className="h-10 w-full rounded-control border border-white/10 bg-[#080F20] px-2.5 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  >
                    <option value="0">Any seats</option>
                    <option value="10">10+ seats</option>
                    <option value="25">25+ seats</option>
                    <option value="50">50+ seats</option>
                    <option value="100">100+ seats</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="home-facility"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Facilities
                  </label>
                  <select
                    id="home-facility"
                    value={facilityFilter}
                    onChange={(event) => setFacilityFilter(event.target.value)}
                    className="h-10 w-full rounded-control border border-white/10 bg-[#080F20] px-2.5 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  >
                    <option value="">Any facility</option>
                    {FACILITY_QUICK_OPTIONS.map((fac) => (
                      <option key={fac} value={fac}>
                        {fac}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="home-building"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Building
                  </label>
                  <select
                    id="home-building"
                    value={buildingFilter}
                    onChange={(event) => setBuildingFilter(event.target.value)}
                    className="h-10 w-full rounded-control border border-white/10 bg-[#080F20] px-2.5 text-caption font-medium text-slate-100 focus:border-cyan-400/60 focus:outline-none"
                  >
                    <option value="">All buildings</option>
                    {buildingOptions.map((bld) => (
                      <option key={bld} value={bld}>
                        {bld}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </form>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-6 sm:py-12">
        {/* ===================================================================
            AUTHENTICATED WORKSPACE METRICS STRIP
           =================================================================== */}
        {user && session && (
          <section aria-label="Workspace telemetry" className="space-y-4">
            {summaryError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-body text-rose-200"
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
                message="Syncing live campus availability and bookings..."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-3">
                {isAdmin ? (
                  <Link
                    to="/approvals"
                    className="group rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all hover:border-cyan-400/35 hover:bg-[#121D34]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wider text-slate-400">
                          Pending Approvals
                        </p>
                        <p className="tabular-nums text-3xl font-bold text-slate-50">
                          {pendingApprovals.length}
                        </p>
                        <p className="text-caption text-slate-400">
                          {pendingApprovals.length === 0
                            ? 'Queue clear — all requests reviewed.'
                            : 'Pending requests awaiting verification.'}
                        </p>
                      </div>
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/12 text-amber-300 ring-1 ring-amber-400/25">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                ) : (
                  <Link
                    to="/bookings"
                    className="group rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all hover:border-cyan-400/35 hover:bg-[#121D34]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wider text-slate-400">
                          Upcoming Reservations
                        </p>
                        <p className="tabular-nums text-3xl font-bold text-slate-50">
                          {upcomingBookings.length}
                        </p>
                        <p className="truncate text-caption text-slate-400">
                          {upcomingBookings[0]
                            ? `Next: ${upcomingBookings[0].spaceName}`
                            : 'No upcoming scheduled bookings.'}
                        </p>
                      </div>
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/12 text-cyan-300 ring-1 ring-cyan-400/25">
                        <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                )}

                <Link
                  to={buildSpacesSearchPath({ availability: 'Available' })}
                  className="group rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all hover:border-emerald-400/35 hover:bg-[#121D34]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-caption font-semibold uppercase tracking-wider text-slate-400">
                        Available Right Now
                      </p>
                      <p className="tabular-nums text-3xl font-bold text-emerald-300">
                        {availableSpaces.length}
                        <span className="ml-1.5 text-body font-medium text-slate-400">
                          / {spaces.length}
                        </span>
                      </p>
                      <p className="text-caption text-slate-400">
                        Active campus spaces open for booking.
                      </p>
                    </div>
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/12 text-emerald-300 ring-1 ring-emerald-400/25">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>

                {isAdmin ? (
                  <Link
                    to="/admin"
                    className="group rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all hover:border-violet-400/40 hover:bg-[#121D34]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wider text-slate-400">
                          Admin Console
                        </p>
                        <p className="text-lg font-bold text-slate-50">
                          Analytics &amp; Inventory
                        </p>
                        <p className="text-caption text-slate-400">
                          Utilization metrics and room controls.
                        </p>
                      </div>
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/25">
                        <BarChart3 className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                ) : (
                  <Link
                    to="/profile"
                    className="group rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all hover:border-violet-400/40 hover:bg-[#121D34]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-caption font-semibold uppercase tracking-wider text-slate-400">
                          Verified Identity
                        </p>
                        <p className="truncate text-lg font-bold text-slate-50">
                          {profile?.fullName ?? user.email ?? 'Campus Member'}
                        </p>
                        <p className="truncate text-caption text-slate-400">
                          {profile?.role ?? 'Student'}
                          {profile?.department ? ` · ${profile.department}` : ''}
                        </p>
                      </div>
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/25">
                        <UserCheck className="h-5 w-5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                )}
              </div>
            )}
          </section>
        )}

        {/* ===================================================================
            REAL-TIME AVAILABILITY CARDS
           =================================================================== */}
        <section id="live-availability" className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-caption font-semibold uppercase tracking-wider text-cyan-300">
                Real-Time Availability
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-slate-50">
                {user && spaces.length > 0
                  ? 'Spaces Open for Immediate Scheduling'
                  : 'Featured Campus Spaces'}
              </h2>
            </div>
            <Link
              to="/spaces"
              className="inline-flex items-center gap-1 text-caption font-semibold text-cyan-300 hover:text-cyan-200"
            >
              <span>View Full Directory</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <AnimatedGroup className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {displayedSpaces.map((space) => (
              <SpaceCard
                key={space.id}
                space={space}
                onViewDetails={(target) =>
                  navigate(user ? `/spaces/${target.id}` : '/spaces')
                }
                secondaryActionLabel="Reserve"
                onSecondaryAction={(target) =>
                  navigate(user ? `/spaces/${target.id}/book` : '/spaces')
                }
              />
            ))}
          </AnimatedGroup>
        </section>

        {/* ===================================================================
            SPLIT PANEL: RESERVATIONS & HISTORY + CAMPUS MAP PREVIEW
           =================================================================== */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left (7 cols): Upcoming Reservations & Booking History */}
          <section
            id="reservations-feed"
            className="space-y-5 rounded-panel border border-white/[0.08] bg-[#0D1526] p-6 shadow-card lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-400/12 text-cyan-300 ring-1 ring-cyan-400/25">
                  <Calendar className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-50">
                    Upcoming Reservations &amp; History
                  </h2>
                  <p className="text-caption text-slate-400">
                    Track confirmed slots, pending reviews, and past activity.
                  </p>
                </div>
              </div>
              <Link
                to="/bookings"
                className="text-caption font-semibold text-cyan-300 hover:text-cyan-200"
              >
                Open My Bookings →
              </Link>
            </div>

            {user ? (
              <div className="space-y-5">
                {/* Upcoming */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                    Upcoming ({upcomingBookings.length})
                  </p>
                  {upcomingBookings.length > 0 ? (
                    <ul className="space-y-2.5">
                      {upcomingBookings.slice(0, 3).map((booking) => (
                        <li key={booking.id}>
                          <Link
                            to={`/bookings/${booking.referenceCode ?? booking.id}`}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-white/[0.07] bg-[#131D33]/80 px-4 py-3 transition-colors hover:border-cyan-400/35"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-body font-semibold text-slate-100">
                                {booking.spaceName}
                              </p>
                              <p className="text-caption text-slate-400">
                                {formatCampusDate(booking.bookingDate)} ·{' '}
                                {formatCampusTimeRange(
                                  booking.startTime,
                                  booking.endTime,
                                )}
                              </p>
                            </div>
                            <StatusBadge status={booking.status} size="sm" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-control border border-white/[0.06] bg-[#091020] px-4 py-3 text-caption text-slate-400">
                      No upcoming reservations scheduled yet.
                    </p>
                  )}
                </div>

                {/* Recent History */}
                <div className="space-y-2.5 border-t border-white/[0.07] pt-4">
                  <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <History className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
                    Recent Booking History
                  </p>
                  {pastOrClosedBookings.length > 0 ? (
                    <ul className="space-y-2">
                      {pastOrClosedBookings.slice(0, 2).map((booking) => (
                        <li
                          key={booking.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-white/[0.06] bg-[#091020] px-4 py-2.5 text-caption"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-200">
                              {booking.spaceName}
                            </span>
                            <span className="ml-2 text-slate-400">
                              {formatCampusDate(booking.bookingDate)}
                            </span>
                          </div>
                          <StatusBadge status={booking.status} size="sm" />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-caption text-slate-400">
                      Completed, cancelled, or past reservations appear here.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-white/[0.08] bg-[#131D33]/80 px-4 py-3">
                    <div>
                      <p className="text-body font-semibold text-slate-100">
                        Main Campus Auditorium
                      </p>
                      <p className="text-caption text-slate-400">
                        14:00 – 16:00 IST · Departmental Seminar
                      </p>
                    </div>
                    <StatusBadge status="Confirmed" size="sm" />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-white/[0.08] bg-[#131D33]/80 px-4 py-3">
                    <div>
                      <p className="text-body font-semibold text-slate-100">
                        Robotics &amp; IoT Studio
                      </p>
                      <p className="text-caption text-slate-400">
                        16:30 – 18:00 IST · Permission Letter Attached
                      </p>
                    </div>
                    <StatusBadge status="Pending Approval" size="sm" />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-cyan-400/20 bg-cyan-400/[0.07] px-4 py-3 text-caption">
                  <span className="text-slate-200">
                    Sign in with your institutional account to track live
                    reservations.
                  </span>
                  <Link
                    to="/login"
                    className="font-semibold text-cyan-300 hover:text-cyan-200"
                  >
                    Sign In →
                  </Link>
                </div>
              </div>
            )}
          </section>

          {/* Right (5 cols): Campus Map Preview & Clear Availability States */}
          <aside
            id="campus-map"
            className="flex flex-col justify-between space-y-5 rounded-panel border border-white/[0.08] bg-[#0D1526] p-6 shadow-card lg:col-span-5"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300 ring-1 ring-violet-400/25">
                    <MapPin className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-50">
                      Campus Map Preview
                    </h2>
                    <p className="text-caption text-slate-400">
                      RCCIIT Campus · 22.5597° N, 88.3964° E
                    </p>
                  </div>
                </div>
              </div>

              {/* Clean Architectural Building Radar Preview */}
              <div className="space-y-2 rounded-card border border-white/[0.08] bg-[#091020] p-4">
                {[
                  { wing: 'Academic Block', desc: 'Classrooms & Auditorium', dot: 'bg-emerald-400' },
                  { wing: 'Technology Wing', desc: 'Computer & Robotics Labs', dot: 'bg-emerald-400' },
                  { wing: 'Central Library', desc: 'Reading & Discussion Rooms', dot: 'bg-amber-400' },
                ].map((item) => (
                  <div
                    key={item.wing}
                    className="flex items-center justify-between rounded-control border border-white/[0.06] bg-[#10192D] px-3.5 py-2.5 text-caption"
                  >
                    <div>
                      <p className="font-semibold text-slate-100">{item.wing}</p>
                      <p className="text-[11px] text-slate-400">{item.desc}</p>
                    </div>
                    <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
                  </div>
                ))}
              </div>

              <Link to="/map" className="block">
                <Button
                  variant="outline"
                  size="md"
                  fullWidth
                  leftIcon={<MapPin className="h-4 w-4 text-cyan-300" />}
                  rightIcon={<ArrowRight className="h-4 w-4" />}
                >
                  Open Interactive Campus Map
                </Button>
              </Link>
            </div>

            {/* Availability States Guide */}
            <div className="space-y-2.5 border-t border-white/[0.07] pt-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Clear Availability States
              </p>
              <div className="flex flex-wrap gap-2">
                <StatusBadge status="Available" size="sm" />
                <StatusBadge status="Pending Approval" size="sm" />
                <StatusBadge status="Under Maintenance" size="sm" />
                <StatusBadge status="Occupied" size="sm" />
              </div>
            </div>
          </aside>
        </div>

        {/* ===================================================================
            CAMPUS SPACE CATEGORIES GRID
           =================================================================== */}
        <section className="space-y-5">
          <div>
            <p className="text-caption font-semibold uppercase tracking-wider text-violet-300">
              Explore By Category
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-50">
              Spaces tailored to every academic &amp; student activity
            </h2>
          </div>

          <AnimatedGroup className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {spaceCategories.map(({ title, examples, icon: Icon, iconBoxClass }) => {
              const stats = categoryCounts[title];
              const hasLiveCounts = Boolean(user && spaces.length > 0);
              return (
                <Link
                  key={title}
                  to={buildSpacesSearchPath({ broadCategory: title })}
                  className="group flex items-start justify-between gap-3 rounded-card border border-white/[0.08] bg-[#0D1526] p-5 shadow-card transition-all hover:border-cyan-400/35 hover:bg-[#121D34]"
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={[
                        'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1',
                        iconBoxClass,
                      ].join(' ')}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-1">
                      <h3 className="font-display text-card-title font-bold text-slate-100 group-hover:text-cyan-300">
                        {title}
                      </h3>
                      <p className="text-caption leading-relaxed text-slate-400">
                        {examples}
                      </p>
                      {hasLiveCounts && (
                        <p className="pt-1 text-caption font-medium text-emerald-300">
                          {stats.available} / {stats.total} available
                        </p>
                      )}
                    </div>
                  </div>
                  <ArrowRight
                    className="mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-300"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </AnimatedGroup>
        </section>
      </div>
    </div>
  );
}
