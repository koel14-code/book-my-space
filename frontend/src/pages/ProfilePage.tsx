import {
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  RefreshCw,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Button,
  EmptyState,
  LoadingState,
  PageHeader,
} from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { updateOwnProfile } from '@/services/profileService';

interface ProfileFormErrors {
  fullName?: string;
  department?: string;
  institutionalId?: string;
}

function formatDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Self-service institutional profile management page (/profile).
 * Only personal fields (`fullName`, `department`, `institutionalId`) are editable;
 * `email`, `id`, and `role` remain strictly read-only.
 */
export function ProfilePage() {
  const { user, profile, isLoading, isProfileLoading, refreshProfile } =
    useAuth();
  const savingRef = useRef(false);

  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [institutionalId, setInstitutionalId] = useState('');
  const [fieldErrors, setFieldErrors] = useState<ProfileFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName ?? '');
    setDepartment(profile.department ?? '');
    setInstitutionalId(profile.institutionalId ?? '');
  }, [profile]);

  if (isLoading || isProfileLoading) {
    return (
      <div className="mx-auto max-w-3xl">
        <LoadingState size="lg" message="Loading your profile details..." />
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <div className="mx-auto max-w-3xl">
        <EmptyState
          icon={AlertCircle}
          heading="Unable to load your profile"
          description="Your institutional profile could not be retrieved right now. Please try reloading."
          action={
            <Button
              variant="primary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void refreshProfile()}
            >
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  const isDirty =
    fullName.trim() !== profile.fullName.trim() ||
    (department.trim() || '') !== (profile.department ?? '') ||
    (institutionalId.trim() || '') !== (profile.institutionalId ?? '');

  const validate = (): ProfileFormErrors => {
    const errors: ProfileFormErrors = {};
    const trimmedName = fullName.trim();
    const trimmedDept = department.trim();
    const trimmedInstId = institutionalId.trim();

    if (!trimmedName) {
      errors.fullName = 'Full name is required.';
    } else if (trimmedName.length > 120) {
      errors.fullName = 'Full name must not exceed 120 characters.';
    }

    if (trimmedDept.length > 120) {
      errors.department = 'Department must not exceed 120 characters.';
    }

    if (trimmedInstId.length > 64) {
      errors.institutionalId = 'Institutional ID must not exceed 64 characters.';
    }

    return errors;
  };

  const handleReset = () => {
    setFullName(profile.fullName ?? '');
    setDepartment(profile.department ?? '');
    setInstitutionalId(profile.institutionalId ?? '');
    setFieldErrors({});
    setSubmitError(null);
    setSuccessMessage(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;

    setSubmitError(null);
    setSuccessMessage(null);

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setFieldErrors({});

    try {
      await updateOwnProfile(user.id, {
        fullName: fullName.trim(),
        department: department.trim() || null,
        institutionalId: institutionalId.trim() || null,
      });
      await refreshProfile();
      setSuccessMessage('Your profile details have been saved.');
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Unable to update your profile right now.',
      );
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        tone="navy"
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-caption font-semibold text-cyan-300">
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            Account Profile
          </span>
        }
        title={profile.fullName}
        description="View your verified institutional role and keep your personal contact and academic details up to date."
        actions={
          <span className="inline-flex items-center gap-1.5 rounded-pill border border-white/[0.14] bg-[#091020]/80 px-3.5 py-1.5 text-caption font-semibold text-slate-100 backdrop-blur-xs">
            <ShieldCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            Role: {profile.role}
          </span>
        }
      />

      {successMessage && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-green-200 bg-green-50 px-4 py-3 text-body text-navy"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-success"
              aria-hidden="true"
            />
            <span>{successMessage}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSuccessMessage(null)}
          >
            Dismiss
          </Button>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-card border border-red-200 bg-red-50 px-4 py-3 text-body text-danger"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Editable Personal Details */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-5 rounded-panel border border-border bg-white p-6 shadow-card sm:p-7 lg:col-span-7"
        >
          <div className="border-b border-border pb-4">
            <h2 className="text-section-title font-semibold text-navy">
              Personal Details
            </h2>
            <p className="mt-1 text-caption text-muted">
              Update your display name, department, or institutional ID.
            </p>
          </div>

          <div>
            <label
              htmlFor="profile-full-name"
              className="mb-1.5 block text-caption font-semibold text-navy"
            >
              Full Name <span className="text-danger">*</span>
            </label>
            <div className="relative">
              <User
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary/70"
                aria-hidden="true"
              />
              <input
                id="profile-full-name"
                type="text"
                maxLength={120}
                disabled={isSaving}
                value={fullName}
                onChange={(event) => {
                  setFullName(event.target.value);
                  setSuccessMessage(null);
                  if (fieldErrors.fullName) {
                    setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.fullName)}
                aria-describedby={
                  fieldErrors.fullName ? 'profile-fullname-error' : undefined
                }
                className={[
                  'h-11 w-full rounded-control border bg-white pr-3 pl-9 text-body text-navy shadow-control focus:outline-none focus:ring-2 disabled:bg-surface',
                  fieldErrors.fullName
                    ? 'border-danger focus:border-danger focus:ring-danger/20'
                    : 'border-border focus:border-primary focus:ring-primary/20',
                ].join(' ')}
              />
            </div>
            {fieldErrors.fullName && (
              <p
                id="profile-fullname-error"
                role="alert"
                className="mt-1.5 text-caption font-medium text-danger"
              >
                {fieldErrors.fullName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-department"
              className="mb-1.5 block text-caption font-semibold text-navy"
            >
              Department{' '}
              <span className="font-normal text-muted">(Optional)</span>
            </label>
            <div className="relative">
              <GraduationCap
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary/70"
                aria-hidden="true"
              />
              <input
                id="profile-department"
                type="text"
                maxLength={120}
                disabled={isSaving}
                placeholder="e.g. Computer Science & Engineering"
                value={department}
                onChange={(event) => {
                  setDepartment(event.target.value);
                  setSuccessMessage(null);
                  if (fieldErrors.department) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      department: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.department)}
                aria-describedby={
                  fieldErrors.department
                    ? 'profile-department-error'
                    : undefined
                }
                className={[
                  'h-11 w-full rounded-control border bg-white pr-3 pl-9 text-body text-navy shadow-control focus:outline-none focus:ring-2 disabled:bg-surface',
                  fieldErrors.department
                    ? 'border-danger focus:border-danger focus:ring-danger/20'
                    : 'border-border focus:border-primary focus:ring-primary/20',
                ].join(' ')}
              />
            </div>
            {fieldErrors.department && (
              <p
                id="profile-department-error"
                role="alert"
                className="mt-1.5 text-caption font-medium text-danger"
              >
                {fieldErrors.department}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-institutional-id"
              className="mb-1.5 block text-caption font-semibold text-navy"
            >
              Institutional / Student ID{' '}
              <span className="font-normal text-muted">(Optional)</span>
            </label>
            <div className="relative">
              <IdCard
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-primary/70"
                aria-hidden="true"
              />
              <input
                id="profile-institutional-id"
                type="text"
                maxLength={64}
                disabled={isSaving}
                placeholder="e.g. 22CS014"
                value={institutionalId}
                onChange={(event) => {
                  setInstitutionalId(event.target.value);
                  setSuccessMessage(null);
                  if (fieldErrors.institutionalId) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      institutionalId: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.institutionalId)}
                aria-describedby={
                  fieldErrors.institutionalId ? 'profile-instid-error' : undefined
                }
                className={[
                  'h-11 w-full rounded-control border bg-white pr-3 pl-9 text-body text-navy shadow-control focus:outline-none focus:ring-2 disabled:bg-surface',
                  fieldErrors.institutionalId
                    ? 'border-danger focus:border-danger focus:ring-danger/20'
                    : 'border-border focus:border-primary focus:ring-primary/20',
                ].join(' ')}
              />
            </div>
            {fieldErrors.institutionalId && (
              <p
                id="profile-instid-error"
                role="alert"
                className="mt-1.5 text-caption font-medium text-danger"
              >
                {fieldErrors.institutionalId}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={!isDirty || isSaving}
              onClick={handleReset}
            >
              Reset
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSaving}
              disabled={!isDirty || isSaving}
              leftIcon={<Save className="h-4 w-4" />}
            >
              {isSaving ? 'Saving Changes...' : 'Save Changes'}
            </Button>
          </div>
        </form>

        {/* Read-Only Account Identity & Role */}
        <aside className="relative space-y-5 overflow-hidden rounded-panel border border-border bg-white p-6 shadow-card lg:col-span-5">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-0.5 bg-cyan-400/70"
          />
          <div className="border-b border-border pb-4">
            <h2 className="text-section-title font-semibold text-navy">
              Account Identity
            </h2>
            <p className="mt-1 text-caption text-muted">
              Protected fields enforced by database access control.
            </p>
          </div>

          <dl className="space-y-4 text-body">
            <div className="rounded-control border border-border bg-surface p-3.5">
              <dt className="flex items-center justify-between gap-2 text-caption font-semibold uppercase tracking-wide text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Institutional Email
                </span>
                <Lock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              </dt>
              <dd className="mt-1.5 break-all font-medium text-navy">
                {profile.email}
              </dd>
              <p className="mt-1 text-xs text-muted">
                Managed by Supabase Auth and cannot be edited here.
              </p>
            </div>

            <div className="rounded-control border border-border bg-surface p-3.5">
              <dt className="flex items-center justify-between gap-2 text-caption font-semibold uppercase tracking-wide text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-primary"
                    aria-hidden="true"
                  />
                  Assigned Role
                </span>
                <Lock className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              </dt>
              <dd className="mt-2">
                <span className="inline-flex items-center rounded-pill border border-blue-200 bg-blue-50 px-3 py-1 text-caption font-semibold text-primary">
                  {profile.role}
                </span>
              </dd>
              <p className="mt-2 text-xs text-muted">
                Roles control booking and approval permissions and cannot be
                self-modified.
              </p>
            </div>

            <div className="space-y-2 border-t border-border/70 pt-3 text-caption">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Account Created</dt>
                <dd className="font-medium text-navy">
                  {formatDate(profile.createdAt)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Last Updated</dt>
                <dd className="font-medium text-navy">
                  {formatDate(profile.updatedAt)}
                </dd>
              </div>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
