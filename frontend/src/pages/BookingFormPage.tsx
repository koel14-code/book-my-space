import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  SearchX,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  SpaceAvailabilityPanel,
  SpaceCard,
} from '@/components/common';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
  StatusBadge,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import {
  BOOKING_PURPOSE_OPTIONS,
  getSpaceBookingPolicy,
} from '@/data/bookingPolicies';
import { useSpaceAvailability } from '@/hooks/useSpaceAvailability';
import { AttachmentServiceError } from '@/services/attachmentService';
import {
  BookingServiceError,
  fetchSpacesAvailabilityForWindow,
  submitBookingRequest,
} from '@/services/bookingService';
import type { BookingSubmissionStage } from '@/services/bookingService';
import { fetchSpaceById, fetchSpaces } from '@/services/spaceService';
import type {
  BookingFormErrors,
  BookingFormValues,
  BookingPurposeOption,
  BookingRecord,
} from '@/types/booking';
import type { CampusSpace } from '@/types/space';
import {
  addCampusDays,
  checkSpaceAvailability,
  formatCampusDate,
  formatCampusTimeRange,
  isOvernightTimeRange,
  isValidCommittedCampusDate,
} from '@/utils/bookingAvailability';
import {
  parseBookAgainLocationState,
  parseSlotPrefillLocationState,
  getSlotPrefillLocationState,
} from '@/utils/bookingFilters';
import {
  getLocalTodayDateString,
  inspectPermissionLetterContent,
  validateBookingForm,
  validatePermissionLetterFile,
} from '@/utils/bookingValidation';
import { getAlternativeSpaceRecommendationsForSpace } from '@/utils/spaceFilters';
import type { AlternativeSpaceRecommendation } from '@/utils/spaceFilters';

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const INITIAL_FORM_VALUES: BookingFormValues = {
  bookingDate: '',
  startTime: '',
  endTime: '',
  participantCount: '',
  purpose: '',
  customPurpose: '',
  additionalNotes: '',
  permissionLetterFile: null,
};

/**
 * Dedicated space reservation request workflow backed by Supabase spaces,
 * privacy-safe live availability (`get_space_availability`), and hardened `create_booking` RPC.
 */
export function BookingFormPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const spaceRequestIdRef = useRef(0);
  const altRequestIdRef = useRef(0);
  const fileValidationIdRef = useRef(0);
  const submittingRef = useRef(false);
  const appliedPrefillKeyRef = useRef<string | null>(null);

  const bookAgainPrefill = useMemo(
    () => parseBookAgainLocationState(location.state),
    [location.state],
  );
  const slotPrefill = useMemo(
    () => parseSlotPrefillLocationState(location.state),
    [location.state],
  );
  const [prefilledSourceId, setPrefilledSourceId] = useState<string | null>(
    null,
  );
  const [slotPrefillApplied, setSlotPrefillApplied] = useState(false);

  const { user, session, isLoading: isAuthLoading } = useAuth();
  const { refreshNotifications } = useNotifications();

  const [space, setSpace] = useState<CampusSpace | null>(null);
  const [allSpaces, setAllSpaces] = useState<CampusSpace[]>([]);
  const [isSpaceLoading, setIsSpaceLoading] = useState(true);
  const [spaceLoadError, setSpaceLoadError] = useState<string | null>(null);

  const [values, setValues] = useState<BookingFormValues>(INITIAL_FORM_VALUES);
  const [errors, setErrors] = useState<BookingFormErrors>({});
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionStage, setSubmissionStage] = useState<
    'idle' | BookingSubmissionStage
  >('idle');
  const [submittedBooking, setSubmittedBooking] = useState<BookingRecord | null>(
    null,
  );
  const [alternativeSpaces, setAlternativeSpaces] = useState<
    AlternativeSpaceRecommendation[]
  >([]);

  const todayDateStr = getLocalTodayDateString();
  const hasCompleteBookingDate = isValidCommittedCampusDate(values.bookingDate);
  const availabilityDate = hasCompleteBookingDate
    ? values.bookingDate
    : todayDateStr;
  const spansMidnight = isOvernightTimeRange(values.startTime, values.endTime);
  const availabilityEndDate = spansMidnight
    ? addCampusDays(availabilityDate, 1)
    : availabilityDate;

  const {
    bookings,
    maintenanceWindows,
    isLoading: isAvailabilityLoading,
    error: availabilityError,
    refresh: refreshAvailability,
  } = useSpaceAvailability(space, availabilityDate, availabilityEndDate);

  const loadTargetSpace = useCallback(async () => {
    const currentRequestId = ++spaceRequestIdRef.current;

    if (!id) {
      setSpace(null);
      setAllSpaces([]);
      setSpaceLoadError(null);
      setIsSpaceLoading(false);
      return;
    }

    setIsSpaceLoading(true);
    setSpaceLoadError(null);
    setAllSpaces([]);

    let resolvedSpace: CampusSpace | null = null;

    try {
      resolvedSpace = await fetchSpaceById(id);
      if (currentRequestId !== spaceRequestIdRef.current) return;
      setSpace(resolvedSpace);
    } catch (error) {
      if (currentRequestId !== spaceRequestIdRef.current) return;
      setSpace(null);
      setSpaceLoadError(
        error instanceof Error
          ? error.message
          : 'Unable to load space details from Supabase.',
      );
      return;
    } finally {
      if (currentRequestId === spaceRequestIdRef.current) {
        setIsSpaceLoading(false);
      }
    }

    if (!resolvedSpace) {
      return;
    }

    try {
      const directorySpaces = await fetchSpaces();
      if (currentRequestId !== spaceRequestIdRef.current) return;
      setAllSpaces(directorySpaces);
    } catch {
      if (currentRequestId !== spaceRequestIdRef.current) return;
      setAllSpaces([]);
    }
  }, [id]);

  const policy = useMemo(
    () => (space ? getSpaceBookingPolicy(space) : null),
    [space],
  );

  useEffect(() => {
    fileValidationIdRef.current += 1;
    setValues(INITIAL_FORM_VALUES);
    setErrors({});
    setConflictError(null);
    setSubmissionStage('idle');
    setSubmittedBooking(null);
    setAlternativeSpaces([]);
    setPrefilledSourceId(null);
    setSlotPrefillApplied(false);
    void loadTargetSpace();
  }, [loadTargetSpace]);

  useEffect(() => {
    if (!space || (!bookAgainPrefill && !slotPrefill)) return;

    const dedupeKey = `${location.key}:${space.id}`;
    if (appliedPrefillKeyRef.current === dedupeKey) return;

    if (bookAgainPrefill) {
      const matchesBookAgain =
        bookAgainPrefill.spaceId === space.id ||
        bookAgainPrefill.spaceId === space.slug ||
        bookAgainPrefill.spaceId === space.dbId;
      if (!matchesBookAgain) return;

      appliedPrefillKeyRef.current = dedupeKey;

      const prefilledCount = Number(bookAgainPrefill.participantCount);
      const exceedsCapacity =
        Number.isInteger(prefilledCount) && prefilledCount > space.capacity;

      setValues({
        ...INITIAL_FORM_VALUES,
        startTime: bookAgainPrefill.startTime,
        endTime: bookAgainPrefill.endTime,
        participantCount: bookAgainPrefill.participantCount,
        purpose: bookAgainPrefill.purpose,
        customPurpose: bookAgainPrefill.customPurpose,
        additionalNotes: bookAgainPrefill.additionalNotes,
        permissionLetterFile: null,
      });
      setPrefilledSourceId(
        bookAgainPrefill.sourceBookingId || 'previous booking',
      );
      setSlotPrefillApplied(false);

      if (exceedsCapacity) {
        setErrors((prev) => ({
          ...prev,
          participantCount: `Previous booking used ${prefilledCount} participants, which exceeds current maximum capacity (${space.capacity}).`,
        }));
      }
      return;
    }

    if (slotPrefill) {
      const matchesSlot =
        slotPrefill.spaceId === space.id ||
        slotPrefill.spaceId === space.slug ||
        slotPrefill.spaceId === space.dbId;
      if (!matchesSlot) return;

      appliedPrefillKeyRef.current = dedupeKey;
      setValues((prev) => ({
        ...prev,
        bookingDate: slotPrefill.bookingDate,
        startTime: slotPrefill.startTime,
        endTime: slotPrefill.endTime,
      }));
      setSlotPrefillApplied(true);
    }
  }, [space, bookAgainPrefill, slotPrefill, location.key]);

  const hasValidTimeRange = Boolean(
    hasCompleteBookingDate &&
      values.bookingDate >= todayDateStr &&
      values.startTime &&
      values.endTime &&
      values.endTime !== values.startTime,
  );

  const slotAvailability = useMemo(() => {
    if (
      !space ||
      !hasValidTimeRange ||
      isAvailabilityLoading ||
      Boolean(availabilityError)
    ) {
      return null;
    }

    return checkSpaceAvailability(
      {
        spaceId: space.id,
        bookingDate: values.bookingDate,
        startTime: values.startTime,
        endTime: values.endTime,
      },
      bookings,
      maintenanceWindows,
    );
  }, [
    space,
    hasValidTimeRange,
    isAvailabilityLoading,
    availabilityError,
    values.bookingDate,
    values.startTime,
    values.endTime,
    bookings,
    maintenanceWindows,
  ]);

  const hasSlotConflict = Boolean(slotAvailability && !slotAvailability.available);

  useEffect(() => {
    const currentAltRequestId = ++altRequestIdRef.current;

    if (
      !space ||
      !session ||
      !hasValidTimeRange ||
      (!hasSlotConflict && space.status === 'Available') ||
      allSpaces.length === 0
    ) {
      setAlternativeSpaces([]);
      return;
    }

    const candidates = getAlternativeSpaceRecommendationsForSpace(
      space,
      allSpaces,
      6,
    ).filter((rec) => Boolean(rec.space.dbId));

    if (candidates.length === 0) {
      setAlternativeSpaces([]);
      return;
    }

    void (async () => {
      try {
        const windowAvailability = await fetchSpacesAvailabilityForWindow(
          values.bookingDate,
          values.startTime,
          values.endTime,
        );
        if (currentAltRequestId !== altRequestIdRef.current) return;

        const availableSet = new Set(
          windowAvailability
            .filter((item) => item.isAvailable)
            .map((item) => item.spaceId),
        );

        const availableCandidates = candidates
          .filter(
            (rec) => rec.space.dbId && availableSet.has(rec.space.dbId),
          )
          .slice(0, 3);

        setAlternativeSpaces(availableCandidates);
      } catch {
        if (currentAltRequestId !== altRequestIdRef.current) return;
        setAlternativeSpaces([]);
      }
    })();
  }, [
    space,
    session,
    allSpaces,
    hasValidTimeRange,
    hasSlotConflict,
    values.bookingDate,
    values.startTime,
    values.endTime,
  ]);

  if (isSpaceLoading) {
    return (
      <div className="space-y-6">
        <LoadingState
          size="lg"
          message="Loading space details and live availability..."
        />
      </div>
    );
  }

  if (spaceLoadError) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load space for booking"
          description={spaceLoadError}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button
                variant="primary"
                size="sm"
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={() => void loadTargetSpace()}
              >
                Try Again
              </Button>
              <Link to="/spaces">
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Back to Discover Spaces
                </Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  if (!space || !policy) {
    return (
      <EmptyState
        icon={SearchX}
        heading="Campus space not found"
        description="The requested space does not exist or cannot be booked because its ID is invalid."
        action={
          <Link to="/spaces">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
            >
              Back to Discover Spaces
            </Button>
          </Link>
        }
      />
    );
  }

  const clearFieldError = (field: keyof BookingFormErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (submittingRef.current) return;

    const file = event.target.files?.[0] ?? null;
    if (!file) return;

    const checkId = ++fileValidationIdRef.current;
    const fileError = validatePermissionLetterFile(file, policy.maxFileSizeMb);
    if (fileError) {
      setValues((prev) => ({ ...prev, permissionLetterFile: null }));
      setErrors((prev) => ({ ...prev, permissionLetterFile: fileError }));
      event.target.value = '';
      return;
    }

    setValues((prev) => ({ ...prev, permissionLetterFile: file }));
    clearFieldError('permissionLetterFile');
    setConflictError(null);

    void inspectPermissionLetterContent(file, policy.maxFileSizeMb).then(
      (inspection) => {
        if (
          checkId !== fileValidationIdRef.current ||
          submittingRef.current ||
          inspection.valid
        ) {
          return;
        }
        setValues((prev) => ({ ...prev, permissionLetterFile: null }));
        setErrors((prev) => ({
          ...prev,
          permissionLetterFile: inspection.error,
        }));
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      },
    );
  };

  const handleRemoveFile = () => {
    if (submittingRef.current) return;

    fileValidationIdRef.current += 1;
    setValues((prev) => ({ ...prev, permissionLetterFile: null }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    clearFieldError('permissionLetterFile');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;

    setConflictError(null);

    if (isAuthLoading) {
      setConflictError('Verifying your session. Please wait a moment and try again.');
      return;
    }

    if (!session || !user) {
      setConflictError(
        'Your session is not authenticated or has expired. Please sign in again to submit a booking.',
      );
      return;
    }

    const validationErrors = validateBookingForm(
      values,
      space,
      policy,
      todayDateStr,
    );

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmittedBooking(null);
      return;
    }

    if (!space.dbId) {
      setConflictError(
        'Space database identifier is missing. Please reload the page and try again.',
      );
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmissionStage(
      values.permissionLetterFile ? 'uploading' : 'submitting',
    );

    try {
      const createdBooking = await submitBookingRequest({
        spaceId: space.dbId,
        bookingDate: values.bookingDate,
        startTime: values.startTime,
        endTime: values.endTime,
        participantCount: Number(values.participantCount.trim()),
        purpose: values.purpose,
        customPurpose:
          values.purpose === 'Other' ? values.customPurpose.trim() : undefined,
        additionalNotes: values.additionalNotes.trim() || undefined,
        userId: user.id,
        permissionLetterFile: values.permissionLetterFile,
        requiresPermissionLetter: policy.requiresPermissionLetter,
        maxFileSizeMb: policy.maxFileSizeMb,
        onStageChange: setSubmissionStage,
      });

      setErrors({});
      setConflictError(null);
      setSubmittedBooking(createdBooking);
      void refreshAvailability();
      void refreshNotifications({ silent: true });
    } catch (error) {
      setSubmittedBooking(null);

      if (error instanceof AttachmentServiceError) {
        if (
          error.code === 'EMPTY_FILE' ||
          error.code === 'FILE_TOO_LARGE' ||
          error.code === 'INVALID_FILENAME' ||
          error.code === 'UNSUPPORTED_FILE_TYPE'
        ) {
          setErrors((prev) => ({
            ...prev,
            permissionLetterFile: error.message,
          }));
        }
        setConflictError(error.message);
      } else if (error instanceof BookingServiceError) {
        if (error.code === 'SLOT_CONFLICT') {
          void refreshAvailability();
        }
        if (error.code === 'PERMISSION_LETTER_REQUIRED') {
          setErrors((prev) => ({
            ...prev,
            permissionLetterFile: error.message,
          }));
        }
        setConflictError(error.message);
      } else {
        setConflictError(
          'Unable to submit your booking request right now. Please check your connection and try again.',
        );
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
      setSubmissionStage('idle');
    }
  };

  if (submittedBooking) {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <section
          aria-live="polite"
          className="relative overflow-hidden rounded-panel border border-green-200 bg-white p-6 shadow-card-hover sm:p-8"
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-success via-emerald-500 to-primary"
          />
          <div className="flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-green-50 text-success ring-1 ring-green-200">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <p className="text-caption font-semibold uppercase tracking-wide text-success">
                  Booking Request Submitted
                </p>
                <h1 className="text-2xl font-bold text-navy">
                  {submittedBooking.status === 'Confirmed'
                    ? 'Your space reservation is confirmed'
                    : 'Your booking request is pending approval'}
                </h1>
                <p className="text-body text-muted">
                  Reference ID:{' '}
                  <span className="font-mono font-semibold text-navy">
                    {submittedBooking.referenceCode ?? submittedBooking.id}
                  </span>
                </p>
              </div>
            </div>
            <StatusBadge status={submittedBooking.status} />
          </div>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div className="space-y-2 rounded-card border border-border bg-surface p-4">
              <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                Selected Space
              </p>
              <p className="text-card-title font-semibold text-navy">
                {submittedBooking.spaceName}
              </p>
              <p className="text-caption text-muted">
                {submittedBooking.spaceCode} · {submittedBooking.building} ·{' '}
                {submittedBooking.floor}
              </p>
            </div>

            <div className="space-y-2 rounded-card border border-border bg-surface p-4">
              <p className="text-caption font-semibold uppercase tracking-wide text-muted">
                Schedule &amp; Attendance
              </p>
              <p className="text-body font-medium text-navy">
                {formatCampusDate(submittedBooking.bookingDate)}
              </p>
              <p className="text-caption text-slate-700">
                {formatCampusTimeRange(
                  submittedBooking.startTime,
                  submittedBooking.endTime,
                )}{' '}
                · {submittedBooking.participantCount} participants
              </p>
            </div>
          </div>

          <dl className="mt-6 space-y-3 rounded-card border border-border bg-white p-4 text-body">
            <div className="flex flex-wrap justify-between gap-2 border-b border-border/70 pb-2.5">
              <dt className="text-muted">Purpose</dt>
              <dd className="font-medium text-navy">{submittedBooking.purpose}</dd>
            </div>

            {submittedBooking.approvalAuthority && (
              <div className="flex flex-wrap justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="text-muted">Approval Authority</dt>
                <dd className="font-medium text-navy">
                  {submittedBooking.approvalAuthority}
                </dd>
              </div>
            )}

            {submittedBooking.permissionLetterFileName && (
              <div className="flex flex-wrap justify-between gap-2 border-b border-border/70 pb-2.5">
                <dt className="text-muted">Permission Letter</dt>
                <dd className="font-medium text-navy">
                  {submittedBooking.permissionLetterFileName}
                </dd>
              </div>
            )}

            {submittedBooking.additionalNotes && (
              <div className="space-y-1">
                <dt className="text-muted">Additional Notes</dt>
                <dd className="text-slate-700">
                  {submittedBooking.additionalNotes}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              size="md"
              leftIcon={<CalendarCheck2 className="h-4 w-4" />}
              onClick={() => navigate('/bookings')}
            >
              Go to My Bookings
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={() => navigate(`/spaces/${space.id}`)}
            >
              Back to Space Details
            </Button>
            <Button
              variant="outline"
              size="md"
              onClick={() => navigate('/spaces')}
            >
              Explore More Spaces
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          to={`/spaces/${space.id}`}
          className="inline-flex items-center gap-1.5 text-caption font-semibold text-primary transition-colors hover:text-primary-hover"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {space.name}
        </Link>

        <PageHeader
          badge={
            <span className="inline-flex items-center gap-1.5 rounded-pill border border-blue-200 bg-blue-50 px-3 py-1 text-caption font-semibold text-primary">
              <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Space Reservation Request
            </span>
          }
          title="Request a Space"
          description="Complete the reservation details below. Time-slot availability is checked against both confirmed bookings and pending approval holds."
        />
      </div>

      {prefilledSourceId && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-blue-200 bg-blue-50 px-4 py-3 text-body text-navy"
        >
          <Sparkles
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>
            Details prefilled from{' '}
            <strong className="font-mono">{prefilledSourceId}</strong>. Choose a
            new booking date (IST), verify live availability and capacity
            {policy.requiresPermissionLetter
              ? ', and attach a fresh permission letter'
              : ''}
            {' '}before submitting your new request.
          </span>
        </div>
      )}

      {space.status !== 'Available' && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-body text-amber-900"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <span>
            Note: <strong>{space.name}</strong> is currently marked as{' '}
            <strong>{space.status}</strong> in the campus directory. Check
            suggested available alternatives below if needed.
          </span>
        </div>
      )}

      {slotPrefillApplied && !prefilledSourceId && values.bookingDate && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-card border border-blue-200 bg-blue-50 px-4 py-3 text-body text-navy"
        >
          <CalendarCheck2
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <span>
            Slot prefilled from availability schedule:{' '}
            <strong>
              {formatCampusDate(values.bookingDate)} ·{' '}
              {formatCampusTimeRange(values.startTime, values.endTime)}
            </strong>
            . Please complete participant count, purpose, and any required
            permission letter before submitting.
          </span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Booking Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-6 rounded-panel border border-border bg-white p-6 shadow-card-hover sm:p-8 lg:col-span-8"
        >
          {(Object.keys(errors).length > 0 || conflictError) && (
            <div
              role="alert"
              className="rounded-control border border-red-200 bg-red-50 px-4 py-3 text-body text-danger"
            >
              {conflictError ??
                'Please fix the highlighted errors below before submitting your booking request.'}
            </div>
          )}

          {/* Section A: Booking Details */}
          <fieldset className="space-y-4">
            <legend className="text-section-title font-semibold text-navy">
              A. Booking Details
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="booking-date"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Booking Date <span className="text-danger">*</span>
                </label>
                <input
                  id="booking-date"
                  type="date"
                  min={todayDateStr}
                  value={values.bookingDate}
                  onChange={(event) => {
                    setValues((prev) => ({
                      ...prev,
                      bookingDate: event.target.value,
                    }));
                    clearFieldError('bookingDate');
                    setConflictError(null);
                  }}
                  aria-invalid={Boolean(errors.bookingDate)}
                  aria-describedby={
                    errors.bookingDate ? 'booking-date-error' : undefined
                  }
                  className={[
                    'h-11 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                    errors.bookingDate
                      ? 'border-danger focus:border-danger focus:ring-danger/20'
                      : 'border-border focus:border-primary focus:ring-primary/20',
                  ].join(' ')}
                />
                {errors.bookingDate ? (
                  <p
                    id="booking-date-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {errors.bookingDate}
                  </p>
                ) : (
                  values.bookingDate &&
                  !hasCompleteBookingDate && (
                    <p className="mt-1.5 text-caption text-muted">
                      Enter a complete 4-digit year (e.g. 2026) to check live
                      availability.
                    </p>
                  )
                )}
              </div>

              <div>
                <label
                  htmlFor="participant-count"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Expected Participants <span className="text-danger">*</span>
                </label>
                <input
                  id="participant-count"
                  type="number"
                  min={1}
                  max={space.capacity}
                  step={1}
                  placeholder={`1 – ${space.capacity}`}
                  value={values.participantCount}
                  onChange={(event) => {
                    setValues((prev) => ({
                      ...prev,
                      participantCount: event.target.value,
                    }));
                    clearFieldError('participantCount');
                  }}
                  aria-invalid={Boolean(errors.participantCount)}
                  aria-describedby={
                    errors.participantCount
                      ? 'participant-count-error'
                      : 'participant-count-help'
                  }
                  className={[
                    'h-11 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                    errors.participantCount
                      ? 'border-danger focus:border-danger focus:ring-danger/20'
                      : 'border-border focus:border-primary focus:ring-primary/20',
                  ].join(' ')}
                />
                {errors.participantCount ? (
                  <p
                    id="participant-count-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {errors.participantCount}
                  </p>
                ) : (
                  <p id="participant-count-help" className="mt-1.5 text-caption text-muted">
                    Maximum capacity for this space is {space.capacity} seats.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="start-time"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Start Time <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <Clock
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary/70"
                    aria-hidden="true"
                  />
                  <input
                    id="start-time"
                    type="time"
                    value={values.startTime}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        startTime: event.target.value,
                      }));
                      clearFieldError('startTime');
                      clearFieldError('endTime');
                      setConflictError(null);
                    }}
                    aria-invalid={Boolean(errors.startTime || hasSlotConflict)}
                    aria-describedby={
                      errors.startTime ? 'start-time-error' : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-3 pl-9 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.startTime || hasSlotConflict
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                </div>
                {errors.startTime && (
                  <p
                    id="start-time-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {errors.startTime}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="end-time"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  End Time <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <Clock
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary/70"
                    aria-hidden="true"
                  />
                  <input
                    id="end-time"
                    type="time"
                    value={values.endTime}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        endTime: event.target.value,
                      }));
                      clearFieldError('endTime');
                      setConflictError(null);
                    }}
                    aria-invalid={Boolean(errors.endTime || hasSlotConflict)}
                    aria-describedby={
                      errors.endTime ? 'end-time-error' : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-3 pl-9 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.endTime || hasSlotConflict
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                </div>
                {errors.endTime && (
                  <p
                    id="end-time-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {errors.endTime}
                  </p>
                )}
                {!errors.endTime && spansMidnight && values.bookingDate && (
                  <p className="mt-1.5 text-caption font-medium text-primary">
                    Overnight booking: ends at {values.endTime} IST on{' '}
                    {formatCampusDate(addCampusDays(values.bookingDate, 1))} (+1
                    day).
                  </p>
                )}
              </div>
            </div>

            {/* Live Availability Indicator */}
            {slotAvailability && (
              <div
                role={slotAvailability.available ? 'status' : 'alert'}
                className={[
                  'rounded-card border px-4 py-3 text-body',
                  slotAvailability.available
                    ? 'border-green-200 bg-green-50 text-navy'
                    : 'border-red-200 bg-red-50 text-danger',
                ].join(' ')}
              >
                <div className="flex items-start gap-2.5">
                  {slotAvailability.available ? (
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-success"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                      aria-hidden="true"
                    />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {slotAvailability.available
                        ? `Available: ${values.bookingDate} (${values.startTime} – ${values.endTime})`
                        : `Slot Unavailable: ${slotAvailability.reason}`}
                    </p>
                    {!slotAvailability.available &&
                      slotAvailability.conflictingBookings.length > 0 && (
                        <ul className="space-y-0.5 text-caption">
                          {slotAvailability.conflictingBookings.map((conflict) => (
                            <li key={conflict.id}>
                              • {conflict.startTime} – {conflict.endTime} (
                              {conflict.status}
                              {conflict.isOwnBooking ? ' · Your Booking' : ''})
                            </li>
                          ))}
                        </ul>
                      )}
                  </div>
                </div>
              </div>
            )}
          </fieldset>

          {/* Section B: Purpose */}
          <fieldset className="space-y-4 border-t border-border pt-6">
            <legend className="text-section-title font-semibold text-navy">
              B. Purpose
            </legend>

            <div>
              <label
                htmlFor="booking-purpose"
                className="mb-1.5 block text-caption font-semibold text-navy"
              >
                Activity Purpose <span className="text-danger">*</span>
              </label>
              <select
                id="booking-purpose"
                value={values.purpose}
                onChange={(event) => {
                  const nextPurpose = event.target.value as
                    | BookingPurposeOption
                    | '';
                  setValues((prev) => ({
                    ...prev,
                    purpose: nextPurpose,
                    customPurpose:
                      nextPurpose === 'Other' ? prev.customPurpose : '',
                  }));
                  clearFieldError('purpose');
                  if (nextPurpose !== 'Other') {
                    clearFieldError('customPurpose');
                  }
                }}
                aria-invalid={Boolean(errors.purpose)}
                aria-describedby={errors.purpose ? 'purpose-error' : undefined}
                className={[
                  'h-11 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                  errors.purpose
                    ? 'border-danger focus:border-danger focus:ring-danger/20'
                    : 'border-border focus:border-primary focus:ring-primary/20',
                ].join(' ')}
              >
                <option value="">Select a booking purpose...</option>
                {BOOKING_PURPOSE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              {errors.purpose && (
                <p
                  id="purpose-error"
                  role="alert"
                  className="mt-1.5 text-caption font-medium text-danger"
                >
                  {errors.purpose}
                </p>
              )}
            </div>

            {values.purpose === 'Other' && (
              <div>
                <label
                  htmlFor="custom-purpose"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Specify Purpose <span className="text-danger">*</span>
                </label>
                <input
                  id="custom-purpose"
                  type="text"
                  maxLength={200}
                  value={values.customPurpose}
                  onChange={(event) => {
                    setValues((prev) => ({
                      ...prev,
                      customPurpose: event.target.value,
                    }));
                    clearFieldError('customPurpose');
                  }}
                  placeholder="Briefly describe the event or activity..."
                  aria-invalid={Boolean(errors.customPurpose)}
                  aria-describedby={
                    errors.customPurpose ? 'custom-purpose-error' : undefined
                  }
                  className={[
                    'h-11 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                    errors.customPurpose
                      ? 'border-danger focus:border-danger focus:ring-danger/20'
                      : 'border-border focus:border-primary focus:ring-primary/20',
                  ].join(' ')}
                />
                {errors.customPurpose && (
                  <p
                    id="custom-purpose-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {errors.customPurpose}
                  </p>
                )}
              </div>
            )}
          </fieldset>

          {/* Section C: Additional Information */}
          <fieldset className="space-y-4 border-t border-border pt-6">
            <legend className="text-section-title font-semibold text-navy">
              C. Additional Information
            </legend>

            <div>
              <label
                htmlFor="additional-notes"
                className="mb-1.5 block text-caption font-semibold text-navy"
              >
                Description / Additional Notes{' '}
                <span className="font-normal text-muted">(Optional)</span>
              </label>
              <textarea
                id="additional-notes"
                rows={3}
                maxLength={1000}
                value={values.additionalNotes}
                onChange={(event) => {
                  setValues((prev) => ({
                    ...prev,
                    additionalNotes: event.target.value,
                  }));
                  clearFieldError('additionalNotes');
                }}
                aria-invalid={Boolean(errors.additionalNotes)}
                aria-describedby={
                  errors.additionalNotes ? 'additional-notes-error' : undefined
                }
                placeholder="Mention AV setup needs, faculty mentor name, or special seating requests..."
                className={[
                  'w-full rounded-control border bg-white p-3 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                  errors.additionalNotes
                    ? 'border-danger focus:border-danger focus:ring-danger/20'
                    : 'border-border focus:border-primary focus:ring-primary/20',
                ].join(' ')}
              />
              {errors.additionalNotes && (
                <p
                  id="additional-notes-error"
                  role="alert"
                  className="mt-1.5 text-caption font-medium text-danger"
                >
                  {errors.additionalNotes}
                </p>
              )}
            </div>
          </fieldset>

          {/* Section D: Permission Letter */}
          <fieldset className="space-y-4 border-t border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-section-title font-semibold text-navy">
                D. Permission Letter
              </legend>
              <span
                className={[
                  'rounded-pill border px-2.5 py-0.5 text-caption font-semibold',
                  policy.requiresPermissionLetter
                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                    : 'border-border bg-surface text-muted',
                ].join(' ')}
              >
                {policy.requiresPermissionLetter
                  ? 'Mandatory for this space'
                  : 'Optional'}
              </span>
            </div>

            <p className="text-body text-muted">
              {policy.requiresPermissionLetter
                ? `Obtain a signed permission letter from ${policy.approvalAuthority ?? 'the responsible institutional authority'} and upload it below for Campus Administrator verification. `
                : 'You may optionally attach a supporting permission letter. '}
              Accepted formats: PDF, JPG, JPEG, PNG (max {policy.maxFileSizeMb} MB).
            </p>

            <input
              ref={fileInputRef}
              id="permission-letter-input"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              disabled={isSubmitting}
              onChange={handleFileChange}
              aria-invalid={Boolean(errors.permissionLetterFile)}
              aria-describedby={
                errors.permissionLetterFile ? 'permission-letter-error' : undefined
              }
              className="sr-only"
            />

            {values.permissionLetterFile ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-blue-200 bg-blue-50/60 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-white text-primary ring-1 ring-blue-100">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-body font-medium text-navy">
                        {values.permissionLetterFile.name}
                      </p>
                      <p className="text-caption text-muted">
                        {formatFileSize(values.permissionLetterFile.size)} ·{' '}
                        {submissionStage === 'uploading'
                          ? 'Uploading securely to private storage...'
                          : submissionStage === 'submitting'
                            ? 'Uploaded · Finalizing booking request...'
                            : 'Ready for secure upload on submission'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isSubmitting}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Replace
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={isSubmitting}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={handleRemoveFile}
                    >
                      Remove
                    </Button>
                  </div>
                </div>

                {submissionStage !== 'idle' && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2 rounded-control border border-blue-200 bg-blue-50 px-3.5 py-2 text-caption font-medium text-primary"
                  >
                    <Loader2
                      className="h-4 w-4 shrink-0 animate-spin"
                      aria-hidden="true"
                    />
                    <span>
                      {submissionStage === 'uploading'
                        ? 'Uploading permission letter to private encrypted storage...'
                        : 'Permission letter uploaded. Submitting your reservation...'}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div
                className={[
                  'flex flex-col items-center justify-center rounded-card border border-dashed p-6 text-center transition-colors',
                  errors.permissionLetterFile
                    ? 'border-danger bg-red-50/40'
                    : 'border-border bg-surface hover:border-primary/50',
                ].join(' ')}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-control bg-blue-50 text-primary ring-1 ring-blue-100">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-body font-medium text-navy">
                  Select a permission letter file
                </p>
                <p className="mt-1 text-caption text-muted">
                  PDF, JPG, JPEG, or PNG up to {policy.maxFileSizeMb} MB
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isSubmitting}
                  className="mt-4"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose File
                </Button>
              </div>
            )}

            {errors.permissionLetterFile && (
              <p
                id="permission-letter-error"
                role="alert"
                className="text-caption font-medium text-danger"
              >
                {errors.permissionLetterFile}
              </p>
            )}
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
            <Button
              variant="outline"
              size="md"
              disabled={isSubmitting}
              onClick={() => navigate(`/spaces/${space.id}`)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={isSubmitting}
              disabled={hasSlotConflict || isSubmitting || isAuthLoading}
              leftIcon={<CalendarPlus className="h-4 w-4" />}
            >
              {submissionStage === 'uploading'
                ? 'Uploading Permission Letter...'
                : isSubmitting
                  ? 'Submitting Request...'
                  : hasSlotConflict
                    ? 'Time Slot Unavailable'
                    : 'Submit Booking Request'}
            </Button>
          </div>
        </form>

        {/* Right Sidebar: Selected Space Summary, Policy & Daily Availability */}
        <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4 lg:self-start">
          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center rounded-pill bg-blue-50 px-2.5 py-0.5 text-caption font-semibold text-primary">
                  {space.category}
                </span>
                <h2 className="text-card-title font-semibold text-navy">
                  {space.name}
                </h2>
                <p className="text-caption font-medium text-muted">
                  {space.code}
                </p>
              </div>
              <StatusBadge status={space.status} size="sm" />
            </div>

            <dl className="space-y-2.5 border-t border-border/80 pt-4 text-body">
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-muted">
                  <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                  Building
                </dt>
                <dd className="font-medium text-navy">{space.building}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-muted">
                  <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                  Floor
                </dt>
                <dd className="font-medium text-navy">{space.floor}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-muted">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  Max Capacity
                </dt>
                <dd className="font-medium text-navy">{space.capacity} seats</dd>
              </div>
            </dl>
          </section>

          <SpaceAvailabilityPanel
            space={space}
            selectedDate={availabilityDate}
            onDateChange={(nextDate) => {
              setValues((prev) => ({ ...prev, bookingDate: nextDate }));
              clearFieldError('bookingDate');
              setConflictError(null);
            }}
            bookings={bookings}
            maintenanceWindows={maintenanceWindows}
            isLoading={isAvailabilityLoading}
            error={availabilityError}
            onRetry={() => void refreshAvailability()}
            onSelectSlot={(slot) => {
              setValues((prev) => ({
                ...prev,
                bookingDate: slot.bookingDate,
                startTime: slot.startTime,
                endTime: slot.endTime,
              }));
              clearFieldError('bookingDate');
              clearFieldError('startTime');
              clearFieldError('endTime');
              setConflictError(null);
            }}
            minDate={todayDateStr}
            requestedStartTime={values.startTime}
            requestedEndTime={values.endTime}
          />

          <section className="space-y-4 rounded-panel border border-border bg-white p-6 shadow-card">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-blue-50 text-primary ring-1 ring-blue-100">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-card-title font-semibold text-navy">
                  Booking Policy &amp; Rules
                </h2>
                <p className="text-caption text-muted">{policy.bookingType}</p>
              </div>
            </div>

            <div className="rounded-control border border-border/80 bg-surface p-3.5 text-caption">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted">Initial Status</span>
                <StatusBadge
                  status={
                    policy.requiresApproval ? 'Pending Approval' : 'Confirmed'
                  }
                  size="sm"
                />
              </div>
              {policy.approvalAuthority && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/70 pt-2">
                  <span className="text-muted">Required Signatory</span>
                  <span className="font-semibold text-navy">
                    {policy.approvalAuthority}
                  </span>
                </div>
              )}
              {policy.requiresApproval && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/70 pt-2">
                  <span className="text-muted">Reviewed By</span>
                  <span className="font-semibold text-navy">
                    Campus Administrator
                  </span>
                </div>
              )}
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/70 pt-2">
                <span className="text-muted">Permission Letter</span>
                <span className="font-semibold text-navy">
                  {policy.requiresPermissionLetter ? 'Required' : 'Optional'}
                </span>
              </div>
            </div>

            <ul className="space-y-2 text-caption leading-relaxed text-slate-600">
              {policy.instructions.map((instruction) => (
                <li key={instruction} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <span>{instruction}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      {/* Slot-Aware Alternative Space Suggestions */}
      {alternativeSpaces.length > 0 && (
        <section className="space-y-4 rounded-panel border border-blue-200/80 bg-blue-50/40 p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-blue-100 text-primary">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-section-title font-semibold text-navy">
                Available Alternative Spaces
              </h2>
              <p className="text-body text-muted">
                These spaces match your requirements closely and are confirmed
                available for {values.bookingDate} (
                {formatCampusTimeRange(values.startTime, values.endTime)}).
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {alternativeSpaces.map((rec) => (
              <SpaceCard
                key={rec.space.id}
                space={rec.space}
                fitNote={rec.fitNote}
                onViewDetails={(target) => navigate(`/spaces/${target.id}`)}
                slotStatusLabel="Open for requested window"
                secondaryActionLabel="Book Slot"
                onSecondaryAction={(target) =>
                  navigate(`/spaces/${target.id}/book`, {
                    state: getSlotPrefillLocationState({
                      spaceId: target.id,
                      bookingDate: values.bookingDate,
                      startTime: values.startTime,
                      endTime: values.endTime,
                    }),
                  })
                }
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
