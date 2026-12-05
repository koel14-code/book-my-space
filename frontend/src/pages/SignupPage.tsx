import {
  AlertCircle,
  BadgeInfo,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';

interface SignupErrors {
  fullName?: string;
  email?: string;
  department?: string;
  institutionalId?: string;
  password?: string;
  confirmPassword?: string;
}

/**
 * Student registration view powered by Supabase Auth and database-triggered profile creation.
 */
export function SignupPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [institutionalId, setInstitutionalId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<SignupErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmationPendingEmail, setConfirmationPendingEmail] = useState<
    string | null
  >(null);

  const clearFieldError = (field: keyof SignupErrors) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      return { ...prev, [field]: undefined };
    });
  };

  const validate = (): SignupErrors => {
    const errors: SignupErrors = {};

    if (!fullName.trim()) {
      errors.fullName = 'Please enter your full name.';
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = 'Please enter your email address.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!department.trim()) {
      errors.department = 'Please enter your academic department.';
    }

    if (!institutionalId.trim()) {
      errors.institutionalId = 'Please enter your student / institutional ID.';
    }

    if (!password) {
      errors.password = 'Please choose a password.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters long.';
    }

    if (!confirmPassword) {
      errors.confirmPassword = 'Please confirm your password.';
    } else if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }

    return errors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);

    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    const result = await signUp({
      fullName,
      email,
      password,
      department,
      institutionalId,
    });

    setIsSubmitting(false);

    if (!result.ok) {
      setSubmitError(result.error ?? 'Unable to complete registration.');
      return;
    }

    if (result.requiresEmailConfirmation) {
      setConfirmationPendingEmail(email.trim());
      return;
    }

    navigate('/', { replace: true });
  };

  if (confirmationPendingEmail) {
    return (
      <div className="bg-campus-grid flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-10">
        <div className="w-full max-w-md rounded-panel border border-green-200 bg-white p-6 text-center shadow-card-hover sm:p-8">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-green-50 text-success ring-1 ring-green-200">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="mt-4 text-xl font-bold text-navy">
            Confirm your email address
          </h1>
          <p className="mt-2 text-body text-slate-600">
            We sent a verification link to{' '}
            <strong className="text-navy">{confirmationPendingEmail}</strong>.
            Please verify your email before signing in to BOOK MY SPACE.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Link to="/login">
              <Button variant="primary" size="md" fullWidth>
                Go to Sign In
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-campus-grid flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-panel border border-border bg-white shadow-card-hover lg:grid-cols-12">
        {/* Institutional Feature Panel (Desktop) */}
        <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/[0.08] bg-gradient-to-br from-[#060B18] via-[#0B1325] to-[#111C33] p-8 text-slate-100 lg:col-span-4 lg:flex">
          <div className="bg-editorial-lines pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative z-10 space-y-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-200 transition-colors hover:text-white"
            >
              ← Back to Overview
            </Link>
            <div className="flex items-center gap-3 pt-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <Building2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="font-display text-base font-bold tracking-tight">
                  BOOK MY SPACE
                </p>
                <p className="text-xs text-blue-100">Find It. Book It. Use It.</p>
              </div>
            </div>

            <h1 className="pt-4 font-display text-2xl font-bold leading-snug tracking-tight">
              Reserve campus rooms in minutes
            </h1>
            <p className="text-sm leading-relaxed text-blue-100/90">
              Create your Student account to inspect real-time room schedules,
              upload permission letters, and receive instant approval updates.
            </p>
          </div>

          <ul className="relative z-10 space-y-3 border-t border-white/15 pt-6 text-xs text-blue-100">
            <li className="flex items-center gap-2.5">
              <CalendarCheck2 className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Instant Direct &amp; Governed bookings</span>
            </li>
            <li className="flex items-center gap-2.5">
              <Clock3 className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Unified Asia/Kolkata (IST) schedules</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Conflict-free PostgreSQL validation</span>
            </li>
          </ul>
        </aside>

        <section className="p-6 sm:p-8 lg:col-span-8 lg:p-10">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-400/12 text-cyan-300 shadow-card">
              <Building2 className="h-6 w-6" aria-hidden="true" />
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-navy">
              BOOK MY SPACE
            </h1>
            <p className="text-caption font-medium text-muted">
              Find It. Book It. Use It.
            </p>
          </div>
          <div className="space-y-1">
            <h2 className="text-section-title font-semibold text-navy">
              Create your account
            </h2>
            <p className="text-body text-muted">
              Register to discover and reserve campus spaces.
            </p>
          </div>

          <div
            role="note"
            className="mt-4 flex items-start gap-2.5 rounded-control border border-blue-200/80 bg-blue-50/60 px-3.5 py-2.5 text-caption text-navy"
          >
            <BadgeInfo className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>
              New self-registrations are provisioned as{' '}
              <strong>Student</strong> accounts. Institutional staff roles are
              assigned separately by administrators.
            </span>
          </div>

          {submitError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-caption font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label
                  htmlFor="signup-full-name"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Full Name <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <User
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/75"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-full-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => {
                      setFullName(event.target.value);
                      clearFieldError('fullName');
                    }}
                    placeholder="Alex Rivera"
                    aria-invalid={Boolean(fieldErrors.fullName)}
                    aria-describedby={
                      fieldErrors.fullName ? 'signup-full-name-error' : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-3 pl-10 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                      fieldErrors.fullName
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                </div>
                {fieldErrors.fullName && (
                  <p
                    id="signup-full-name-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {fieldErrors.fullName}
                  </p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="signup-email"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Email Address <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/75"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      clearFieldError('email');
                    }}
                    placeholder="alex.rivera@campus.edu"
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={
                      fieldErrors.email ? 'signup-email-error' : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-3 pl-10 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                      fieldErrors.email
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                </div>
                {fieldErrors.email && (
                  <p
                    id="signup-email-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-department"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Department <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <GraduationCap
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/75"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-department"
                    type="text"
                    value={department}
                    onChange={(event) => {
                      setDepartment(event.target.value);
                      clearFieldError('department');
                    }}
                    placeholder="Computer Science"
                    aria-invalid={Boolean(fieldErrors.department)}
                    aria-describedby={
                      fieldErrors.department
                        ? 'signup-department-error'
                        : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-3 pl-10 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                      fieldErrors.department
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                </div>
                {fieldErrors.department && (
                  <p
                    id="signup-department-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {fieldErrors.department}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-institutional-id"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Institutional ID <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <IdCard
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/75"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-institutional-id"
                    type="text"
                    value={institutionalId}
                    onChange={(event) => {
                      setInstitutionalId(event.target.value);
                      clearFieldError('institutionalId');
                    }}
                    placeholder="STU-2026-0142"
                    aria-invalid={Boolean(fieldErrors.institutionalId)}
                    aria-describedby={
                      fieldErrors.institutionalId
                        ? 'signup-id-error'
                        : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-3 pl-10 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                      fieldErrors.institutionalId
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                </div>
                {fieldErrors.institutionalId && (
                  <p
                    id="signup-id-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {fieldErrors.institutionalId}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Password <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/75"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      clearFieldError('password');
                      clearFieldError('confirmPassword');
                    }}
                    placeholder="Min. 6 characters"
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={
                      fieldErrors.password ? 'signup-password-error' : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-11 pl-10 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                      fieldErrors.password
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p
                    id="signup-password-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="signup-confirm-password"
                  className="mb-1.5 block text-caption font-semibold text-navy"
                >
                  Confirm Password <span className="text-danger">*</span>
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/75"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => {
                      setConfirmPassword(event.target.value);
                      clearFieldError('confirmPassword');
                    }}
                    placeholder="Re-enter password"
                    aria-invalid={Boolean(fieldErrors.confirmPassword)}
                    aria-describedby={
                      fieldErrors.confirmPassword
                        ? 'signup-confirm-error'
                        : undefined
                    }
                    className={[
                      'h-11 w-full rounded-control border bg-white pr-11 pl-10 text-body text-navy shadow-control placeholder:text-muted focus:outline-none focus:ring-2',
                      fieldErrors.confirmPassword
                        ? 'border-danger focus:border-danger focus:ring-danger/20'
                        : 'border-border focus:border-primary focus:ring-primary/20',
                    ].join(' ')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirm password'
                        : 'Show confirm password'
                    }
                    className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldErrors.confirmPassword && (
                  <p
                    id="signup-confirm-error"
                    role="alert"
                    className="mt-1.5 text-caption font-medium text-danger"
                  >
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isSubmitting}
              leftIcon={<UserPlus className="h-4 w-4" />}
            >
              Create Student Account
            </Button>
          </form>

          <p className="mt-6 border-t border-border pt-5 text-center text-body text-muted">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-semibold text-primary hover:text-primary-hover"
            >
              Sign in
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
