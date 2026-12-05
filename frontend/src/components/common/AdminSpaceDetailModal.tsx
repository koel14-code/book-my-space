import {
  Building2,
  CheckCircle2,
  Edit3,
  Layers,
  Power,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type {
  AdminSpaceRecord,
  AdminSpaceUtilizationRow,
} from '@/types/adminSpace';
import { formatCampusDateTime } from '@/utils/bookingAvailability';

export interface AdminSpaceDetailModalProps {
  space: AdminSpaceRecord | null;
  utilization?: AdminSpaceUtilizationRow;
  isUpdatingActivation?: boolean;
  onClose: () => void;
  onEdit: (space: AdminSpaceRecord) => void;
  onRequestToggleActivation: (space: AdminSpaceRecord) => void;
}

/**
 * Inspects full active or inactive space details, policy configuration, facilities,
 * and aggregated utilization counters inside Admin Space Management.
 */
export function AdminSpaceDetailModal({
  space,
  utilization,
  isUpdatingActivation = false,
  onClose,
  onEdit,
  onRequestToggleActivation,
}: AdminSpaceDetailModalProps) {
  useEffect(() => {
    if (!space) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isUpdatingActivation) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [space, isUpdatingActivation, onClose]);

  if (!space) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-space-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/80 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!isUpdatingActivation) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-panel border border-white/12 bg-[#0D1526] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-caption font-semibold text-primary">
                {space.code}
              </span>
              <span className="inline-flex items-center rounded-pill bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                {space.category} · {space.broadCategory}
              </span>
              <StatusBadge status={space.status} size="sm" />
              <span
                className={[
                  'inline-flex items-center gap-1 rounded-pill border px-2 py-0.5 text-[11px] font-semibold',
                  space.isActive
                    ? 'border-green-200 bg-green-50 text-success'
                    : 'border-red-200 bg-red-50 text-danger',
                ].join(' ')}
              >
                {space.isActive ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <XCircle className="h-3 w-3" aria-hidden="true" />
                )}
                {space.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            <h2
              id="admin-space-detail-title"
              className="text-lg font-semibold text-navy"
            >
              {space.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isUpdatingActivation}
            aria-label="Close space details"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-navy"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-body">
          <dl className="grid gap-3 rounded-card border border-border bg-surface p-4 text-caption sm:grid-cols-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-muted">Building</dt>
                <dd className="font-semibold text-navy">{space.building}</dd>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-muted">Floor</dt>
                <dd className="font-semibold text-navy">{space.floor}</dd>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-muted">Capacity</dt>
                <dd className="font-semibold text-navy">
                  {space.capacity} seats
                </dd>
              </div>
            </div>
          </dl>

          <div className="space-y-1.5">
            <p className="text-caption font-semibold uppercase tracking-wide text-muted">
              Description
            </p>
            <p className="leading-relaxed text-slate-700">
              {space.description || 'No description provided.'}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 rounded-card border border-border p-4">
              <p className="flex items-center gap-1.5 text-caption font-semibold text-navy">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                Booking Policy
              </p>
              <p className="text-caption text-slate-700">
                Type: <strong className="text-navy">{space.bookingType}</strong>
              </p>
              {space.bookingType === 'Approval Required' && (
                <>
                  <p className="text-caption text-slate-700">
                    Signatory:{' '}
                    <strong className="text-navy">
                      {space.responsibleAuthority ?? 'Not set'}
                    </strong>
                  </p>
                  <p className="text-caption text-slate-700">
                    Permission Letter:{' '}
                    <strong className="text-navy">
                      {space.requiresPermissionLetter ? 'Required' : 'Optional'}
                    </strong>
                  </p>
                </>
              )}
              <p className="pt-1 font-mono text-[11px] text-muted">
                Slug: {space.slug ?? '—'}
              </p>
            </div>

            <div className="space-y-1.5 rounded-card border border-border p-4">
              <p className="text-caption font-semibold text-navy">
                Utilization Snapshot
              </p>
              {utilization ? (
                <div className="space-y-1 text-caption text-slate-700">
                  <p>
                    Confirmed:{' '}
                    <strong className="text-navy">
                      {utilization.confirmedBookings}
                    </strong>{' '}
                    ({utilization.confirmedHours} hrs)
                  </p>
                  <p>
                    Pending Approvals:{' '}
                    <strong className="text-navy">
                      {utilization.pendingBookings}
                    </strong>
                  </p>
                  <p>
                    Upcoming Active Holds:{' '}
                    <strong className="text-navy">
                      {utilization.upcomingActiveBookings}
                    </strong>
                  </p>
                </div>
              ) : (
                <p className="text-caption text-muted">
                  No booking metrics recorded yet.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-caption font-semibold uppercase tracking-wide text-muted">
              Associated Facilities
            </p>
            {space.facilityNames.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {space.facilityNames.map((facility) => (
                  <span
                    key={facility}
                    className="rounded-pill border border-border bg-surface px-2.5 py-1 text-caption font-medium text-navy"
                  >
                    {facility}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-caption text-muted">No facilities assigned.</p>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-caption font-semibold uppercase tracking-wide text-muted">
              Permitted Activities
            </p>
            {space.permittedActivities.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {space.permittedActivities.map((activity) => (
                  <span
                    key={activity}
                    className="rounded-pill border border-blue-200 bg-blue-50 px-2.5 py-1 text-caption font-medium text-primary"
                  >
                    {activity}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-caption text-muted">
                No permitted activities listed.
              </p>
            )}
          </div>

          {(space.createdAt || space.updatedAt) && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 text-[11px] text-muted">
              {space.createdAt && (
                <span>Created: {formatCampusDateTime(space.createdAt)}</span>
              )}
              {space.updatedAt && (
                <span>Last Updated: {formatCampusDateTime(space.updatedAt)}</span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-surface px-6 py-4">
          <Button
            variant={space.isActive ? 'danger' : 'secondary'}
            size="sm"
            isLoading={isUpdatingActivation}
            leftIcon={<Power className="h-3.5 w-3.5" />}
            onClick={() => onRequestToggleActivation(space)}
          >
            {space.isActive ? 'Deactivate Space' : 'Activate Space'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
            onClick={() => onEdit(space)}
          >
            Edit Space
          </Button>
        </div>
      </div>
    </div>
  );
}
