import {
  AlertCircle,
  Building2,
  Check,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { discoveryCategories } from '@/data/mockSpaces';
import {
  AdminSpaceServiceError,
  createAdminFacility,
  createAdminSpace,
  updateAdminSpace,
} from '@/services/adminSpaceService';
import type {
  AdminSpaceFormErrors,
  AdminSpaceFormValues,
  AdminSpaceRecord,
  SpaceAvailabilityStatus,
} from '@/types/adminSpace';
import type { ApprovalAuthority, BookingType } from '@/types/booking';
import type { DiscoveryCategoryName, FacilityRecord } from '@/types/space';
import {
  ADMIN_AVAILABILITY_STATUS_OPTIONS,
  ADMIN_RESPONSIBLE_AUTHORITY_OPTIONS,
  createAdminSpaceFormValuesFromRecord,
  createEmptyAdminSpaceFormValues,
  getBroadCategoryForDiscoveryCategory,
  normalizePermittedActivities,
  validateAdminSpaceForm,
} from '@/utils/adminSpaceValidation';

export interface AdminSpaceFormModalProps {
  /** Controls modal visibility. */
  isOpen: boolean;
  /** Existing space when editing, or null when creating a new space. */
  spaceToEdit: AdminSpaceRecord | null;
  /** Reusable facilities catalog from public.facilities. */
  facilities: FacilityRecord[];
  /** Invoked to close the modal without saving. */
  onClose: () => void;
  /** Invoked after a facility is added inline so parent catalogs refresh. */
  onFacilityCreated: (created: FacilityRecord) => void;
  /** Invoked after a space is created or updated cleanly. */
  onSaved: (saved: AdminSpaceRecord, mode: 'create' | 'edit') => void;
}

/**
 * Polished modal form backing Admin space creation, editing, policy assignment,
 * atomic facility association sync, and inline reusable facility creation.
 */
export function AdminSpaceFormModal({
  isOpen,
  spaceToEdit,
  facilities,
  onClose,
  onFacilityCreated,
  onSaved,
}: AdminSpaceFormModalProps) {
  const isEdit = Boolean(spaceToEdit);

  const [values, setValues] = useState<AdminSpaceFormValues>(
    createEmptyAdminSpaceFormValues,
  );
  const [errors, setErrors] = useState<AdminSpaceFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [activityInput, setActivityInput] = useState('');
  const [allowSlugOverride, setAllowSlugOverride] = useState(false);

  // Inline reusable facility creation
  const [showNewFacilityRow, setShowNewFacilityRow] = useState(false);
  const [newFacilityName, setNewFacilityName] = useState('');
  const [facilityCreateError, setFacilityCreateError] = useState<string | null>(
    null,
  );
  const [isCreatingFacility, setIsCreatingFacility] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    setValues(
      spaceToEdit
        ? createAdminSpaceFormValuesFromRecord(spaceToEdit)
        : createEmptyAdminSpaceFormValues(),
    );
    setErrors({});
    setSubmitError(null);
    setActivityInput('');
    setAllowSlugOverride(false);
    setShowNewFacilityRow(false);
    setNewFacilityName('');
    setFacilityCreateError(null);
  }, [isOpen, spaceToEdit]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting && !isCreatingFacility) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, isCreatingFacility, onClose]);

  if (!isOpen) {
    return null;
  }

  const mappedBroadCategory = getBroadCategoryForDiscoveryCategory(
    values.category,
  );

  const clearFieldError = (field: keyof AdminSpaceFormErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleAddActivity = () => {
    const trimmed = activityInput.trim();
    if (!trimmed) return;

    const nextList = normalizePermittedActivities([
      ...values.permittedActivities,
      trimmed,
    ]);
    setValues((prev) => ({ ...prev, permittedActivities: nextList }));
    setActivityInput('');
    clearFieldError('permittedActivities');
  };

  const handleActivityKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddActivity();
    }
  };

  const handleRemoveActivity = (activity: string) => {
    setValues((prev) => ({
      ...prev,
      permittedActivities: prev.permittedActivities.filter(
        (item) => item !== activity,
      ),
    }));
    clearFieldError('permittedActivities');
  };

  const toggleFacility = (facilityId: string) => {
    setValues((prev) => ({
      ...prev,
      facilityIds: prev.facilityIds.includes(facilityId)
        ? prev.facilityIds.filter((id) => id !== facilityId)
        : [...prev.facilityIds, facilityId],
    }));
  };

  const handleBookingTypeChange = (nextType: BookingType) => {
    setValues((prev) => ({
      ...prev,
      bookingType: nextType,
      requiresPermissionLetter:
        nextType === 'Direct' ? false : prev.requiresPermissionLetter,
      responsibleAuthority:
        nextType === 'Direct' ? '' : prev.responsibleAuthority,
    }));
    clearFieldError('bookingType');
    clearFieldError('responsibleAuthority');
    clearFieldError('requiresPermissionLetter');
  };

  const handleCreateFacility = async () => {
    if (isCreatingFacility) return;
    setFacilityCreateError(null);

    const trimmed = newFacilityName.trim();
    if (!trimmed) {
      setFacilityCreateError('Enter a facility name before adding.');
      return;
    }

    setIsCreatingFacility(true);
    try {
      const created = await createAdminFacility(trimmed);
      onFacilityCreated(created);
      setValues((prev) => ({
        ...prev,
        facilityIds: prev.facilityIds.includes(created.id)
          ? prev.facilityIds
          : [...prev.facilityIds, created.id],
      }));
      setNewFacilityName('');
      setShowNewFacilityRow(false);
    } catch (error) {
      setFacilityCreateError(
        error instanceof AdminSpaceServiceError
          ? error.message
          : 'Unable to create facility right now.',
      );
    } finally {
      setIsCreatingFacility(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    setSubmitError(null);

    // Include any un-added activity text safely on submit
    const pendingActivity = activityInput.trim();
    const mergedValues: AdminSpaceFormValues = pendingActivity
      ? {
          ...values,
          permittedActivities: normalizePermittedActivities([
            ...values.permittedActivities,
            pendingActivity,
          ]),
        }
      : values;

    const validationErrors = validateAdminSpaceForm(mergedValues);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setSubmitError(
        'Please fix the highlighted validation errors before saving.',
      );
      return;
    }

    const basePayload = {
      name: mergedValues.name.trim(),
      code: mergedValues.code.trim(),
      category: mergedValues.category,
      building: mergedValues.building.trim(),
      floor: mergedValues.floor.trim(),
      capacity: Number(mergedValues.capacity.trim()),
      description: mergedValues.description.trim(),
      availabilityStatus: mergedValues.availabilityStatus,
      permittedActivities: mergedValues.permittedActivities,
      bookingType: mergedValues.bookingType,
      requiresPermissionLetter:
        mergedValues.bookingType === 'Approval Required'
          ? mergedValues.requiresPermissionLetter
          : false,
      responsibleAuthority:
        mergedValues.bookingType === 'Approval Required'
          ? (mergedValues.responsibleAuthority as ApprovalAuthority)
          : null,
      facilityIds: mergedValues.facilityIds,
      imageUrl: mergedValues.imageUrl.trim() || null,
    };

    setIsSubmitting(true);
    try {
      let saved: AdminSpaceRecord;

      if (isEdit && spaceToEdit) {
        const slugToSend =
          allowSlugOverride && mergedValues.slug.trim()
            ? mergedValues.slug.trim().toLowerCase()
            : null;
        saved = await updateAdminSpace(spaceToEdit.dbId, {
          ...basePayload,
          slug: slugToSend,
        });
      } else {
        saved = await createAdminSpace({
          ...basePayload,
          slug: mergedValues.slug.trim().toLowerCase() || null,
          isActive: mergedValues.isActive,
        });
      }

      onSaved(saved, isEdit ? 'edit' : 'create');
    } catch (error) {
      if (error instanceof AdminSpaceServiceError) {
        if (error.code === 'DUPLICATE_CODE') {
          setErrors((prev) => ({ ...prev, code: error.message }));
        } else if (error.code === 'DUPLICATE_SLUG') {
          setAllowSlugOverride(true);
          setErrors((prev) => ({ ...prev, slug: error.message }));
        } else if (error.code === 'CAPACITY_REDUCTION_CONFLICT') {
          setErrors((prev) => ({ ...prev, capacity: error.message }));
        }
        setSubmitError(error.message);
      } else {
        setSubmitError(
          'Unable to save space changes right now. Please try again.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-space-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/80 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!isSubmitting && !isCreatingFacility) {
          onClose();
        }
      }}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-panel border border-white/12 bg-[#0D1526] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-blue-50 text-primary ring-1 ring-blue-100">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="admin-space-modal-title"
                className="text-lg font-semibold text-navy"
              >
                {isEdit ? `Edit Space · ${spaceToEdit?.code}` : 'Add Campus Space'}
              </h2>
              <p className="text-caption text-muted">
                {isEdit
                  ? 'Update space specifications, booking policy, and facility associations.'
                  : 'Publish a new space to the campus directory with policy and facilities.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting || isCreatingFacility}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-navy disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-body text-danger"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Core Identity & Location */}
            <fieldset className="space-y-4">
              <legend className="text-sm font-semibold text-navy">
                Space Details &amp; Capacity
              </legend>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-space-name"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Space Name <span className="text-danger">*</span>
                  </label>
                  <input
                    id="admin-space-name"
                    type="text"
                    value={values.name}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        name: event.target.value,
                      }));
                      clearFieldError('name');
                    }}
                    placeholder="e.g. Innovation Design Studio"
                    className={[
                      'h-10 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.name
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.name && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="admin-space-code"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Space Code <span className="text-danger">*</span>
                  </label>
                  <input
                    id="admin-space-code"
                    type="text"
                    value={values.code}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        code: event.target.value,
                      }));
                      clearFieldError('code');
                    }}
                    placeholder="e.g. TECH-405"
                    className={[
                      'h-10 w-full rounded-control border bg-white px-3 font-mono text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.code
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.code && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.code}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-space-category"
                      className="text-caption font-semibold text-navy"
                    >
                      Category <span className="text-danger">*</span>
                    </label>
                    <span className="inline-flex items-center rounded-pill bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-primary">
                      Group: {mappedBroadCategory}
                    </span>
                  </div>
                  <select
                    id="admin-space-category"
                    value={values.category}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        category: event.target.value as DiscoveryCategoryName,
                      }));
                      clearFieldError('category');
                    }}
                    className="h-10 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    {discoveryCategories.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-space-availability"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Availability Status <span className="text-danger">*</span>
                  </label>
                  <select
                    id="admin-space-availability"
                    value={values.availabilityStatus}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        availabilityStatus: event.target
                          .value as SpaceAvailabilityStatus,
                      }));
                      clearFieldError('availabilityStatus');
                    }}
                    className="h-10 w-full rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    {ADMIN_AVAILABILITY_STATUS_OPTIONS.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="admin-space-building"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Building <span className="text-danger">*</span>
                  </label>
                  <input
                    id="admin-space-building"
                    type="text"
                    value={values.building}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        building: event.target.value,
                      }));
                      clearFieldError('building');
                    }}
                    placeholder="e.g. Technology Wing"
                    className={[
                      'h-10 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.building
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.building && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.building}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="admin-space-floor"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Floor <span className="text-danger">*</span>
                  </label>
                  <input
                    id="admin-space-floor"
                    type="text"
                    value={values.floor}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        floor: event.target.value,
                      }));
                      clearFieldError('floor');
                    }}
                    placeholder="e.g. 2nd Floor"
                    className={[
                      'h-10 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.floor
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.floor && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.floor}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="admin-space-capacity"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Capacity (seats) <span className="text-danger">*</span>
                  </label>
                  <input
                    id="admin-space-capacity"
                    type="number"
                    min={1}
                    max={10000}
                    step={1}
                    value={values.capacity}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        capacity: event.target.value,
                      }));
                      clearFieldError('capacity');
                    }}
                    className={[
                      'h-10 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.capacity
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.capacity && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.capacity}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-space-description"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Description
                </label>
                <textarea
                  id="admin-space-description"
                  rows={3}
                  maxLength={2000}
                  value={values.description}
                  onChange={(event) => {
                    setValues((prev) => ({
                      ...prev,
                      description: event.target.value,
                    }));
                    clearFieldError('description');
                  }}
                  placeholder="Describe layout, seating, acoustics, and intended academic or event usage..."
                  className="w-full rounded-control border border-border bg-white px-3 py-2 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                {errors.description && (
                  <p className="mt-1 text-caption font-medium text-danger">
                    {errors.description}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="admin-space-image-url"
                    className="mb-1.5 block text-caption font-semibold text-navy"
                  >
                    Image URL (optional)
                  </label>
                  <input
                    id="admin-space-image-url"
                    type="text"
                    value={values.imageUrl}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        imageUrl: event.target.value,
                      }));
                      clearFieldError('imageUrl');
                    }}
                    placeholder="https://... or /images/space.jpg"
                    className={[
                      'h-10 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                      errors.imageUrl
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.imageUrl && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.imageUrl}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="admin-space-slug"
                      className="flex items-center gap-1 text-caption font-semibold text-navy"
                    >
                      {isEdit && !allowSlugOverride && (
                        <Lock className="h-3 w-3 text-muted" aria-hidden="true" />
                      )}
                      <span>URL Slug {isEdit ? '(preserved)' : '(optional)'}</span>
                    </label>
                    {isEdit && (
                      <button
                        type="button"
                        onClick={() => setAllowSlugOverride((prev) => !prev)}
                        className="text-[11px] font-semibold text-primary hover:underline"
                      >
                        {allowSlugOverride ? 'Keep existing slug' : 'Edit slug'}
                      </button>
                    )}
                  </div>
                  <input
                    id="admin-space-slug"
                    type="text"
                    value={values.slug}
                    disabled={isEdit && !allowSlugOverride}
                    onChange={(event) => {
                      setValues((prev) => ({
                        ...prev,
                        slug: event.target.value,
                      }));
                      clearFieldError('slug');
                    }}
                    placeholder={
                      isEdit ? 'Preserved automatically' : 'Auto-generated from code'
                    }
                    className={[
                      'h-10 w-full rounded-control border px-3 font-mono text-caption shadow-control focus:outline-none focus:ring-2',
                      isEdit && !allowSlugOverride
                        ? 'border-border bg-surface text-muted'
                        : errors.slug
                          ? 'border-danger bg-white text-navy focus:border-danger focus:ring-danger/20'
                          : 'border-border bg-white text-navy focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  {errors.slug && (
                    <p className="mt-1 text-caption font-medium text-danger">
                      {errors.slug}
                    </p>
                  )}
                </div>
              </div>

              {!isEdit && (
                <label className="inline-flex cursor-pointer items-center gap-2.5 text-body text-navy">
                  <input
                    type="checkbox"
                    checked={values.isActive}
                    onChange={(event) =>
                      setValues((prev) => ({
                        ...prev,
                        isActive: event.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-primary"
                  />
                  <span>Publish space immediately as Active</span>
                </label>
              )}
            </fieldset>

            {/* Booking Policy & Authority */}
            <fieldset className="space-y-4 border-t border-border pt-5">
              <legend className="flex items-center gap-2 text-sm font-semibold text-navy">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Booking Policy &amp; Approval Routing</span>
              </legend>

              <div className="grid gap-3 sm:grid-cols-2">
                {(['Direct', 'Approval Required'] as const).map((option) => {
                  const selected = values.bookingType === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => handleBookingTypeChange(option)}
                      aria-pressed={selected}
                      className={[
                        'flex flex-col items-start rounded-card border p-3.5 text-left transition-colors',
                        selected
                          ? 'border-primary bg-blue-50/70 ring-1 ring-primary/30'
                          : 'border-border bg-surface hover:border-primary/40',
                      ].join(' ')}
                    >
                      <span className="text-body font-semibold text-navy">
                        {option}
                      </span>
                      <span className="mt-0.5 text-caption text-muted">
                        {option === 'Direct'
                          ? 'Reservations are auto-confirmed immediately.'
                          : 'Requires Central Administrator review & signatory.'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {values.bookingType === 'Approval Required' && (
                <div className="grid gap-4 rounded-card border border-border bg-surface p-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="admin-space-authority"
                      className="mb-1.5 block text-caption font-semibold text-navy"
                    >
                      Responsible Signatory Authority{' '}
                      <span className="text-danger">*</span>
                    </label>
                    <select
                      id="admin-space-authority"
                      value={values.responsibleAuthority}
                      onChange={(event) => {
                        setValues((prev) => ({
                          ...prev,
                          responsibleAuthority: event.target
                            .value as ApprovalAuthority | '',
                        }));
                        clearFieldError('responsibleAuthority');
                      }}
                      className={[
                        'h-10 w-full rounded-control border bg-white px-3 text-body text-navy shadow-control focus:outline-none focus:ring-2',
                        errors.responsibleAuthority
                          ? 'border-danger focus:border-danger focus:ring-danger/20'
                          : 'border-border focus:border-primary focus:ring-primary/20',
                      ].join(' ')}
                    >
                      <option value="">Select signatory authority...</option>
                      {ADMIN_RESPONSIBLE_AUTHORITY_OPTIONS.map((auth) => (
                        <option key={auth} value={auth}>
                          {auth}
                        </option>
                      ))}
                    </select>
                    {errors.responsibleAuthority && (
                      <p className="mt-1 text-caption font-medium text-danger">
                        {errors.responsibleAuthority}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center sm:pt-5">
                    <label className="flex cursor-pointer items-center gap-2.5 text-body text-navy">
                      <input
                        type="checkbox"
                        checked={values.requiresPermissionLetter}
                        onChange={(event) => {
                          setValues((prev) => ({
                            ...prev,
                            requiresPermissionLetter: event.target.checked,
                          }));
                          clearFieldError('requiresPermissionLetter');
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-primary"
                      />
                      <span>Require signed permission letter upload</span>
                    </label>
                  </div>
                </div>
              )}
            </fieldset>

            {/* Permitted Activities */}
            <fieldset className="space-y-3 border-t border-border pt-5">
              <legend className="flex items-center gap-2 text-sm font-semibold text-navy">
                <Tag className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Permitted Activities</span>
              </legend>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={activityInput}
                  onChange={(event) => setActivityInput(event.target.value)}
                  onKeyDown={handleActivityKeyDown}
                  placeholder="e.g. Guest Lectures, Workshops (press Enter or click Add)"
                  aria-label="Add permitted activity"
                  className="h-10 flex-1 rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  leftIcon={<Plus className="h-4 w-4" />}
                  onClick={handleAddActivity}
                >
                  Add Activity
                </Button>
              </div>

              {errors.permittedActivities && (
                <p className="text-caption font-medium text-danger">
                  {errors.permittedActivities}
                </p>
              )}

              {values.permittedActivities.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {values.permittedActivities.map((activity) => (
                    <span
                      key={activity}
                      className="inline-flex items-center gap-1.5 rounded-pill border border-blue-200 bg-blue-50 px-3 py-1 text-caption font-medium text-navy"
                    >
                      <span>{activity}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveActivity(activity)}
                        aria-label={`Remove ${activity}`}
                        className="rounded-full p-0.5 text-muted hover:bg-blue-100 hover:text-navy"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-caption text-muted">
                  No permitted activity tags added yet.
                </p>
              )}
            </fieldset>

            {/* Facilities Selection & Inline Creation */}
            <fieldset className="space-y-3 border-t border-border pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-sm font-semibold text-navy">
                  Associated Facilities ({values.facilityIds.length} selected)
                </legend>
                <button
                  type="button"
                  onClick={() => {
                    setFacilityCreateError(null);
                    setShowNewFacilityRow((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 text-caption font-semibold text-primary hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{showNewFacilityRow ? 'Cancel' : 'Add New Facility'}</span>
                </button>
              </div>

              {showNewFacilityRow && (
                <div className="space-y-2 rounded-card border border-blue-200 bg-blue-50/50 p-3.5">
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={newFacilityName}
                      onChange={(event) => {
                        setNewFacilityName(event.target.value);
                        setFacilityCreateError(null);
                      }}
                      placeholder="New facility name (e.g. Smart Podium)"
                      aria-label="New facility name"
                      className="h-9 flex-1 rounded-control border border-border bg-white px-3 text-body text-navy shadow-control focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      isLoading={isCreatingFacility}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      onClick={() => void handleCreateFacility()}
                    >
                      Save Facility
                    </Button>
                  </div>
                  {facilityCreateError && (
                    <p className="text-caption font-medium text-danger">
                      {facilityCreateError}
                    </p>
                  )}
                </div>
              )}

              {facilities.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {facilities.map((facility) => {
                    const checked = values.facilityIds.includes(facility.id);
                    return (
                      <label
                        key={facility.id}
                        className={[
                          'flex cursor-pointer items-center gap-2.5 rounded-control border px-3 py-2 text-caption font-medium transition-colors',
                          checked
                            ? 'border-primary bg-blue-50/70 text-navy'
                            : 'border-border bg-surface text-slate-700 hover:border-primary/40',
                        ].join(' ')}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFacility(facility.id)}
                          className="h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-primary"
                        />
                        <span className="truncate">{facility.name}</span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <p className="text-caption text-muted">
                  No facilities found in catalog. Add one above to get started.
                </p>
              )}
            </fieldset>
          </div>

          {/* Sticky Footer */}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border bg-surface px-6 py-4">
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={isSubmitting || isCreatingFacility}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSubmitting}
              disabled={isCreatingFacility}
              leftIcon={
                isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )
              }
            >
              {isEdit ? 'Save Space Changes' : 'Create Space'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
