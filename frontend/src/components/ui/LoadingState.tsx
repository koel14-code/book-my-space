import { Loader2 } from 'lucide-react';

export type LoadingSize = 'sm' | 'md' | 'lg';

export interface LoadingStateProps {
  /** Optional status message shown beneath the spinner. */
  message?: string;
  /** Spinner size preset. */
  size?: LoadingSize;
  /** Optional presentation variant: centered status card or multi-card skeleton grid. */
  variant?: 'spinner' | 'skeleton';
  /** Additional container classes. */
  className?: string;
}

const spinnerSizeMap: Record<LoadingSize, string> = {
  sm: 'h-5 w-5',
  md: 'h-7 w-7',
  lg: 'h-9 w-9',
};

const paddingMap: Record<LoadingSize, string> = {
  sm: 'py-6',
  md: 'py-10',
  lg: 'py-14',
};

/**
 * Accessible loading indicator for pending views and async content regions.
 */
export function LoadingState({
  message = 'Loading campus spaces...',
  size = 'md',
  variant = 'spinner',
  className = '',
}: LoadingStateProps) {
  if (variant === 'skeleton') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className={['space-y-4', className].filter(Boolean).join(' ')}
      >
        <div className="flex items-center gap-2.5 text-caption font-medium text-muted">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span>{message}</span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="animate-pulse space-y-3 rounded-card border border-border bg-white p-5 shadow-card"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="h-5 w-20 rounded-pill bg-slate-200/80" />
                <div className="h-5 w-16 rounded-pill bg-slate-200/70" />
              </div>
              <div className="h-5 w-3/4 rounded bg-slate-200/90" />
              <div className="h-3.5 w-1/3 rounded bg-slate-100" />
              <div className="grid grid-cols-2 gap-2 rounded-control bg-surface p-3">
                <div className="h-3.5 rounded bg-slate-200/70" />
                <div className="h-3.5 rounded bg-slate-200/70" />
                <div className="col-span-2 h-3.5 w-2/3 rounded bg-slate-200/70" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={[
        'flex flex-col items-center justify-center rounded-panel border border-border bg-white px-6 text-center shadow-card',
        paddingMap[size],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50/90 ring-1 ring-blue-100">
        <Loader2
          className={`${spinnerSizeMap[size]} animate-spin text-primary`}
          aria-hidden="true"
        />
      </span>
      {message ? (
        <p className="mt-3.5 text-body font-medium text-muted">{message}</p>
      ) : (
        <span className="sr-only">Loading</span>
      )}
    </div>
  );
}
