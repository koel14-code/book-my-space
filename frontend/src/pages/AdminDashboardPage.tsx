import {
  AlertCircle,
  BarChart3,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Layers,
  PowerOff,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  StatCard,
  StatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import {
  AdminSpaceServiceError,
  fetchAdminDashboardSummary,
} from '@/services/adminSpaceService';
import type { AdminDashboardSummary } from '@/types/adminSpace';
import { isAdminRole } from '@/utils/bookingEligibility';

type UtilizationStatusFilter = 'All' | 'Active' | 'Inactive';

interface DonutSegment {
  label: string;
  value: number;
  color: string;
  dotClass: string;
}

function buildDonutArcs(segments: readonly DonutSegment[], radius = 40) {
  const total = segments.reduce((sum, seg) => sum + seg.value, 0);
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return {
    total,
    circumference,
    arcs: segments.map((seg) => {
      const fraction = total > 0 ? seg.value / total : 0;
      const length = fraction * circumference;
      const arc = {
        ...seg,
        fraction,
        dashArray: `${length} ${circumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return arc;
    }),
  };
}

/**
 * Central Administrator Analytics Dashboard (/admin) backed strictly by
 * `admin_get_dashboard_summary` (aggregate metrics only; zero student PII).
 */
export function AdminDashboardPage() {
  const { user, session, profile, isLoading: isAuthLoading, isProfileLoading } =
    useAuth();
  const requestSeqRef = useRef(0);

  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] =
    useState<UtilizationStatusFilter>('All');

  const isAdmin = isAdminRole(profile?.role);

  const loadSummary = useCallback(async () => {
    const seq = ++requestSeqRef.current;

    if (isAuthLoading || isProfileLoading) {
      setIsLoading(true);
      setLoadError(null);
      return;
    }

    if (!session || !user || !isAdmin) {
      setSummary(null);
      setLoadError(
        'Only the designated Central Administrator can load this dashboard.',
      );
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const payload = await fetchAdminDashboardSummary();
      if (seq !== requestSeqRef.current) return;
      setSummary(payload);
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      setSummary(null);
      setLoadError(
        error instanceof AdminSpaceServiceError
          ? error.message
          : 'Unable to load the Administrator dashboard summary.',
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [isAuthLoading, isProfileLoading, session, user, isAdmin]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const filteredUtilization = useMemo(() => {
    if (!summary) return [];
    if (statusFilter === 'Active') {
      return summary.spaceUtilization.filter((row) => row.isActive);
    }
    if (statusFilter === 'Inactive') {
      return summary.spaceUtilization.filter((row) => !row.isActive);
    }
    return summary.spaceUtilization;
  }, [summary, statusFilter]);

  const maxConfirmedHours = useMemo(() => {
    if (!summary || summary.spaceUtilization.length === 0) return 1;
    const peak = Math.max(
      ...summary.spaceUtilization.map((row) => row.confirmedHours),
    );
    return peak > 0 ? peak : 1;
  }, [summary]);

  return (
    <div className="space-y-8">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Central Administrator Console
          </span>
        }
        title="Admin Dashboard"
        description="Monitor campus space inventory, reservation throughput, pending approvals, and per-space utilization."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              size="md"
              disabled={isLoading}
              leftIcon={
                <RefreshCw
                  className={['h-4 w-4', isLoading ? 'animate-spin' : ''].join(' ')}
                />
              }
              onClick={() => void loadSummary()}
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
            >
              Refresh
            </Button>
            <Link to="/approvals">
              <Button
                variant="outline"
                size="md"
                leftIcon={<Clock3 className="h-4 w-4" />}
                className="border-white/30 bg-white/10 text-white hover:bg-white/20"
              >
                Approvals Queue
              </Button>
            </Link>
            <Link to="/admin/spaces">
              <Button
                variant="primary"
                size="md"
                leftIcon={<SlidersHorizontal className="h-4 w-4" />}
              >
                Manage Spaces
              </Button>
            </Link>
          </div>
        }
      />

      {isLoading ? (
        <LoadingState
          size="lg"
          message="Loading live Administrator dashboard metrics..."
        />
      ) : loadError ? (
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load Admin Dashboard"
          description={loadError}
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadSummary()}
            >
              Retry
            </Button>
          }
        />
      ) : !summary ? (
        <EmptyState
          icon={Building2}
          heading="No dashboard data available"
          description="Dashboard summary metrics could not be retrieved right now."
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadSummary()}
            >
              Refresh
            </Button>
          }
        />
      ) : (
        <>
          {/* Space Inventory KPIs */}
          <section aria-label="Space inventory statistics" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-section-title font-semibold text-navy">
                Space Inventory Overview
              </h2>
              <span className="text-caption text-muted">
                {summary.availableSpaces} available · {summary.maintenanceSpaces}{' '}
                under maintenance
              </span>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label="Total Spaces"
                value={summary.totalSpaces}
                icon={Building2}
                tone="navy"
              />
              <StatCard
                label="Active Spaces"
                value={summary.activeSpaces}
                icon={CheckCircle2}
                tone="success"
              />
              <div className="rounded-card border border-border bg-white p-card shadow-card">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-caption font-medium text-muted">
                      Inactive Spaces
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-navy">
                      {summary.inactiveSpaces}
                    </p>
                  </div>
                  <span
                    className={[
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-control ring-1',
                      summary.inactiveSpaces > 0
                        ? 'bg-red-50 text-danger ring-red-200'
                        : 'bg-slate-100 text-muted ring-slate-200',
                    ].join(' ')}
                  >
                    <PowerOff className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Booking Activity KPIs */}
          <section aria-label="Booking metrics" className="space-y-3">
            <h2 className="text-section-title font-semibold text-navy">
              Reservation &amp; Approval Throughput
            </h2>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard
                label="Total Bookings"
                value={summary.totalBookings}
                icon={Layers}
                tone="navy"
              />
              <StatCard
                label="Pending Approvals"
                value={summary.pendingApprovals}
                icon={Clock3}
                tone="warning"
              />
              <StatCard
                label="Confirmed Bookings"
                value={summary.confirmedBookings}
                icon={CalendarCheck2}
                tone="success"
              />
              <div className="rounded-card border border-border bg-white p-card shadow-card">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-caption font-medium text-muted">
                      Rejected Bookings
                    </p>
                    <p className="text-2xl font-bold tracking-tight text-navy">
                      {summary.rejectedBookings}
                    </p>
                  </div>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-red-50 text-danger ring-1 ring-red-200">
                    <XCircle className="h-5 w-5" aria-hidden="true" />
                  </span>
                </div>
              </div>
              <StatCard
                label="Cancelled Bookings"
                value={summary.cancelledBookings}
                icon={XCircle}
                tone="neutral"
              />
            </div>
          </section>

          {/* Visual Analytics Charts */}
          <section
            aria-label="Campus analytics visualizations"
            className="grid gap-5 lg:grid-cols-2"
          >
            {/* Space Inventory Status Donut */}
            {(() => {
              const occupiedOrOtherActive = Math.max(
                0,
                summary.activeSpaces -
                  summary.availableSpaces -
                  summary.maintenanceSpaces,
              );
              const donut = buildDonutArcs([
                {
                  label: 'Available',
                  value: summary.availableSpaces,
                  color: '#34D399',
                  dotClass: 'bg-success',
                },
                {
                  label: 'Under Maintenance',
                  value: summary.maintenanceSpaces,
                  color: '#FBBF24',
                  dotClass: 'bg-warning',
                },
                ...(occupiedOrOtherActive > 0
                  ? [
                      {
                        label: 'Occupied / Held',
                        value: occupiedOrOtherActive,
                        color: '#22D3EE',
                        dotClass: 'bg-primary',
                      },
                    ]
                  : []),
                {
                  label: 'Inactive',
                  value: summary.inactiveSpaces,
                  color: '#F87171',
                  dotClass: 'bg-danger',
                },
              ]);

              return (
                <div className="rounded-panel border border-border bg-white p-5 shadow-card sm:p-6">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-card-title font-semibold text-navy">
                        Space Availability Mix
                      </h2>
                      <p className="text-caption text-muted">
                        Live inventory split across active &amp; deactivated rooms.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-col items-center gap-6 sm:flex-row">
                    <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
                      <svg
                        viewBox="0 0 104 104"
                        className="h-32 w-32 -rotate-90"
                        role="img"
                        aria-label={`Space breakdown out of ${donut.total} spaces`}
                      >
                        <circle
                          cx="52"
                          cy="52"
                          r="40"
                          fill="none"
                          stroke="#1E293B"
                          strokeWidth="12"
                        />
                        {donut.total > 0 &&
                          donut.arcs.map((arc) =>
                            arc.value > 0 ? (
                              <circle
                                key={arc.label}
                                cx="52"
                                cy="52"
                                r="40"
                                fill="none"
                                stroke={arc.color}
                                strokeWidth="12"
                                strokeDasharray={arc.dashArray}
                                strokeDashoffset={arc.dashOffset}
                                strokeLinecap="butt"
                              />
                            ) : null,
                          )}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="tabular-nums text-2xl font-bold text-navy">
                          {summary.totalSpaces}
                        </span>
                        <span className="text-[11px] font-medium text-muted">
                          Spaces
                        </span>
                      </div>
                    </div>

                    <ul className="w-full flex-1 space-y-2.5 text-caption">
                      {donut.arcs.map((arc) => {
                        const pct = Math.round(arc.fraction * 100);
                        return (
                          <li
                            key={arc.label}
                            className="flex items-center justify-between gap-3 rounded-control border border-border/70 bg-surface/70 px-3 py-2"
                          >
                            <span className="inline-flex items-center gap-2 font-medium text-navy">
                              <span
                                className={`h-2.5 w-2.5 rounded-full ${arc.dotClass}`}
                                aria-hidden="true"
                              />
                              {arc.label}
                            </span>
                            <span className="tabular-nums font-semibold text-navy">
                              {arc.value}{' '}
                              <span className="font-normal text-muted">
                                ({pct}%)
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              );
            })()}

            {/* Booking Outcomes Stacked Distribution */}
            {(() => {
              const total = Math.max(1, summary.totalBookings);
              const bars = [
                {
                  label: 'Confirmed',
                  value: summary.confirmedBookings,
                  barClass: 'bg-success',
                  textClass: 'text-success',
                },
                {
                  label: 'Pending Approval',
                  value: summary.pendingApprovals,
                  barClass: 'bg-warning',
                  textClass: 'text-amber-700',
                },
                {
                  label: 'Rejected',
                  value: summary.rejectedBookings,
                  barClass: 'bg-danger',
                  textClass: 'text-danger',
                },
                {
                  label: 'Cancelled',
                  value: summary.cancelledBookings,
                  barClass: 'bg-slate-400',
                  textClass: 'text-slate-600',
                },
              ];

              return (
                <div className="rounded-panel border border-border bg-white p-5 shadow-card sm:p-6">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-card-title font-semibold text-navy">
                        Reservation Outcomes Distribution
                      </h2>
                      <p className="text-caption text-muted">
                        Share of total bookings by lifecycle status.
                      </p>
                    </div>
                    <span className="tabular-nums rounded-pill border border-border bg-surface px-2.5 py-0.5 text-caption font-semibold text-navy">
                      {summary.totalBookings} total
                    </span>
                  </div>

                  {/* Proportional Stacked Bar */}
                  <div
                    className="mt-5 flex h-3.5 w-full overflow-hidden rounded-full bg-[#091020] ring-1 ring-white/[0.08]"
                    role="img"
                    aria-label="Booking lifecycle distribution bar"
                  >
                    {summary.totalBookings > 0 &&
                      bars.map((item) =>
                        item.value > 0 ? (
                          <div
                            key={item.label}
                            className={`h-full ${item.barClass}`}
                            style={{
                              width: `${(item.value / total) * 100}%`,
                            }}
                            title={`${item.label}: ${item.value}`}
                          />
                        ) : null,
                      )}
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-2.5">
                    {bars.map((item) => {
                      const pct =
                        summary.totalBookings > 0
                          ? Math.round((item.value / total) * 100)
                          : 0;
                      return (
                        <div
                          key={item.label}
                          className="rounded-control border border-border/80 bg-surface/80 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-caption font-medium text-muted">
                              {item.label}
                            </span>
                            <span
                              className={`h-2 w-2 rounded-full ${item.barClass}`}
                              aria-hidden="true"
                            />
                          </div>
                          <p
                            className={`tabular-nums mt-1 text-lg font-bold ${item.textClass}`}
                          >
                            {item.value}
                            <span className="ml-1.5 text-caption font-normal text-muted">
                              ({pct}%)
                            </span>
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </section>

          {/* Per-Space Utilization Overview */}
          <section
            aria-label="Space utilization overview"
            className="space-y-4 rounded-panel border border-border bg-white p-5 shadow-card sm:p-6"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-blue-50 text-primary ring-1 ring-blue-100">
                  <BarChart3 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-section-title font-semibold text-navy">
                    Space Utilization Overview
                  </h2>
                  <p className="text-caption text-muted">
                    Aggregated reservations and confirmed usage hours per space
                    (student identity and booking notes are omitted).
                  </p>
                </div>
              </div>

              <div
                role="group"
                aria-label="Filter utilization by space status"
                className="flex flex-wrap gap-1.5"
              >
                {(['All', 'Active', 'Inactive'] as const).map((option) => {
                  const active = statusFilter === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(option)}
                      className={[
                        'rounded-pill border px-3 py-1 text-caption font-medium transition-colors',
                        active
                          ? 'border-cyan-400 bg-cyan-400 text-[#04121F] font-semibold shadow-control'
                          : 'border-white/[0.1] bg-[#091020] text-slate-300 hover:border-cyan-400/40 hover:bg-cyan-400/10 hover:text-cyan-200',
                      ].join(' ')}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>

            {summary.spaceUtilization.length === 0 ? (
              <EmptyState
                icon={Building2}
                heading="No spaces configured yet"
                description="Add campus spaces in Space Management to track inventory and utilization."
                action={
                  <Link to="/admin/spaces">
                    <Button variant="primary" size="sm">
                      Open Space Management
                    </Button>
                  </Link>
                }
              />
            ) : filteredUtilization.length === 0 ? (
              <EmptyState
                icon={BarChart3}
                heading={`No ${statusFilter.toLowerCase()} spaces`}
                description="Try switching the status filter to inspect utilization across other spaces."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setStatusFilter('All')}
                  >
                    Show All Spaces
                  </Button>
                }
              />
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-body">
                    <thead>
                      <tr className="border-b border-border text-caption font-semibold uppercase tracking-wide text-muted">
                        <th className="py-3 pr-4">Space</th>
                        <th className="px-3 py-3">Category</th>
                        <th className="px-3 py-3">State</th>
                        <th className="px-3 py-3 text-right">Confirmed</th>
                        <th className="px-3 py-3 text-right">Pending</th>
                        <th className="px-3 py-3 text-right">Upcoming</th>
                        <th className="py-3 pl-4">Confirmed Hours</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/80">
                      {filteredUtilization.map((row) => {
                        const pct = Math.min(
                          100,
                          Math.round(
                            (row.confirmedHours / maxConfirmedHours) * 100,
                          ),
                        );

                        return (
                          <tr
                            key={row.spaceId}
                            className="transition-colors hover:bg-surface/70"
                          >
                            <td className="py-3.5 pr-4">
                              <p className="font-semibold text-navy">
                                {row.spaceName}
                              </p>
                              <p className="text-caption text-muted">
                                <span className="font-mono">{row.spaceCode}</span> ·{' '}
                                {row.building} · {row.capacity} seats
                              </p>
                            </td>
                            <td className="px-3 py-3.5 text-caption text-slate-700">
                              {row.category}
                            </td>
                            <td className="px-3 py-3.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <StatusBadge
                                  status={row.availabilityStatus}
                                  size="sm"
                                />
                                {!row.isActive && (
                                  <span className="rounded-pill border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-danger">
                                    Inactive
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-3.5 text-right font-semibold text-navy">
                              {row.confirmedBookings}
                              <span className="ml-1 text-caption font-normal text-muted">
                                / {row.totalBookings}
                              </span>
                            </td>
                            <td className="px-3 py-3.5 text-right">
                              <span
                                className={
                                  row.pendingBookings > 0
                                    ? 'font-semibold text-amber-700'
                                    : 'text-muted'
                                }
                              >
                                {row.pendingBookings}
                              </span>
                            </td>
                            <td className="px-3 py-3.5 text-right font-medium text-navy">
                              {row.upcomingActiveBookings}
                            </td>
                            <td className="min-w-44 py-3.5 pl-4">
                              <div className="flex items-center justify-between gap-2 text-caption">
                                <span className="font-semibold text-navy">
                                  {row.confirmedHours} hrs
                                </span>
                              </div>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-primary transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="grid gap-3 md:hidden">
                  {filteredUtilization.map((row) => {
                    const pct = Math.min(
                      100,
                      Math.round((row.confirmedHours / maxConfirmedHours) * 100),
                    );
                    return (
                      <article
                        key={row.spaceId}
                        className="space-y-3 rounded-card border border-border bg-surface p-4"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-navy">
                              {row.spaceName}
                            </p>
                            <p className="text-caption text-muted">
                              <span className="font-mono">{row.spaceCode}</span> ·{' '}
                              {row.building}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <StatusBadge
                              status={row.availabilityStatus}
                              size="sm"
                            />
                            {!row.isActive && (
                              <span className="rounded-pill border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-danger">
                                Inactive
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 rounded-control border border-border bg-white p-2.5 text-center text-caption">
                          <div>
                            <p className="text-muted">Confirmed</p>
                            <p className="font-semibold text-navy">
                              {row.confirmedBookings}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted">Pending</p>
                            <p className="font-semibold text-amber-700">
                              {row.pendingBookings}
                            </p>
                          </div>
                          <div>
                            <p className="text-muted">Hours</p>
                            <p className="font-semibold text-navy">
                              {row.confirmedHours}
                            </p>
                          </div>
                        </div>

                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
