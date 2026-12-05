import {
  AlertCircle,
  Building2,
  CalendarCheck2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';

interface LoginErrors {
  email?: string;
  password?: string;
}

/**
 * Email and password login view powered by Supabase Auth.
 */
export function LoginPage() {
  const { signIn, authError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<LoginErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const rawFrom = (location.state as { from?: string } | null)?.from;
  const redirectTo =
    rawFrom &&
    rawFrom.startsWith('/') &&
    !rawFrom.startsWith('/login') &&
    !rawFrom.startsWith('/signup')
      ? rawFrom
      : '/';

  const validate = (): LoginErrors => {
    const errors: LoginErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Please enter your institutional email.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!password) {
      errors.password = 'Please enter your password.';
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

    const result = await signIn({ email, password });
    setIsSubmitting(false);

    if (!result.ok) {
      setSubmitError(result.error ?? 'Unable to sign in.');
      return;
    }

    navigate(redirectTo, { replace: true });
  };

  const bannerError = submitError ?? authError;

  return (
    <div className="bg-campus-grid flex min-h-screen items-center justify-center bg-surface px-4 py-10">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-panel border border-border bg-white shadow-card-hover lg:grid-cols-12">
        {/* Institutional Feature Panel (Desktop) */}
        <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/[0.08] bg-gradient-to-br from-[#060B18] via-[#0B1325] to-[#111C33] p-8 text-slate-100 lg:col-span-5 lg:flex">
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
                <p className="text-base font-bold tracking-tight">
                  BOOK MY SPACE
                </p>
                <p className="text-xs text-blue-100">Find It. Book It. Use It.</p>
              </div>
            </div>

            <h1 className="pt-4 text-2xl font-bold leading-snug tracking-tight">
              Smart Campus Space Discovery &amp; Reservation
            </h1>
            <p className="text-sm leading-relaxed text-blue-100/90">
              Reserve classrooms, laboratories, auditoriums, and study zones
              with real-time IST availability and transparent governance.
            </p>
          </div>

          <ul className="relative z-10 space-y-3 border-t border-white/15 pt-6 text-xs text-blue-100">
            <li className="flex items-center gap-2.5">
              <CalendarCheck2 className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Live Monday–Sunday slot availability</span>
            </li>
            <li className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Role-based approvals &amp; signed permission letters</span>
            </li>
            <li className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 shrink-0 text-blue-200" aria-hidden="true" />
              <span>Interactive campus building &amp; floor directory</span>
            </li>
          </ul>
        </aside>

        {/* Sign In Form */}
        <section className="p-6 sm:p-8 lg:col-span-7 lg:p-10">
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
              Sign in to your account
            </h2>
            <p className="text-body text-muted">
              Access campus space discovery, reservations, and approvals.
            </p>
          </div>

          {bannerError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-caption font-medium text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{bannerError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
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
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="name@campus.edu"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={
                    fieldErrors.email ? 'login-email-error' : undefined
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
                  id="login-email-error"
                  role="alert"
                  className="mt-1.5 text-caption font-medium text-danger"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="login-password"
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
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        password: undefined,
                      }));
                    }
                  }}
                  placeholder="Enter your password"
                  aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={
                    fieldErrors.password ? 'login-password-error' : undefined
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
                  id="login-password-error"
                  role="alert"
                  className="mt-1.5 text-caption font-medium text-danger"
                >
                  {fieldErrors.password}
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isSubmitting}
              leftIcon={<LogIn className="h-4 w-4" />}
            >
              Sign In
            </Button>
          </form>

          <p className="mt-6 border-t border-border pt-5 text-center text-body text-muted">
            New to BOOK MY SPACE?{' '}
            <Link
              to="/signup"
              state={location.state}
              className="font-semibold text-primary hover:text-primary-hover"
            >
              Create a Student Account
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
