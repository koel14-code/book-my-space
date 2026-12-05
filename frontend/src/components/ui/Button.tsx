import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual hierarchy style for the button. */
  variant?: ButtonVariant;
  /** Size preset controlling padding and typography. */
  size?: ButtonSize;
  /** Optional icon rendered before button text. */
  leftIcon?: ReactNode;
  /** Optional icon rendered after button text. */
  rightIcon?: ReactNode;
  /** Stretches button to fill container width when true. */
  fullWidth?: boolean;
  /** Shows an inline spinner and disables interactions while true. */
  isLoading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-b from-primary to-primary-hover text-white shadow-[0_2px_8px_-2px_rgb(59_130_246/0.55)] hover:brightness-105 hover:shadow-[0_6px_16px_-4px_rgb(59_130_246/0.55)] focus-visible:ring-primary/40 disabled:opacity-55',
  secondary:
    'bg-navy text-white shadow-control hover:bg-navy/92 hover:shadow-sm focus-visible:ring-navy/35 disabled:bg-navy/45',
  outline:
    'border border-slate-200/95 bg-white text-navy shadow-control hover:border-primary/45 hover:bg-blue-50/55 focus-visible:ring-primary/35 disabled:bg-surface disabled:text-muted',
  danger:
    'bg-danger text-white shadow-control hover:bg-red-600 hover:shadow-sm focus-visible:ring-danger/40 disabled:bg-danger/50',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8.5 gap-1.5 px-3.5 text-caption',
  md: 'h-10 gap-2 px-4 text-body',
  lg: 'h-11.5 gap-2 px-5.5 text-body',
};

/**
 * Reusable action button supporting primary, secondary, outline, and danger variants.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  leftIcon,
  rightIcon,
  fullWidth = false,
  isLoading = false,
  disabled,
  type = 'button',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={[
        'inline-flex items-center justify-center rounded-control font-semibold whitespace-nowrap transition-all ease-ui',
        'active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white',
        'disabled:cursor-not-allowed disabled:active:scale-100',
        variantClasses[variant],
        sizeClasses[size],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        leftIcon && (
          <span className="inline-flex shrink-0" aria-hidden="true">
            {leftIcon}
          </span>
        )
      )}
      <span>{children}</span>
      {!isLoading && rightIcon && (
        <span className="inline-flex shrink-0" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  );
}
