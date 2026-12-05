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
    'bg-cyan-400 text-[#04121F] shadow-[0_2px_12px_-3px_rgb(34_211_238/0.45)] hover:bg-cyan-300 focus-visible:ring-cyan-400/50 disabled:opacity-50',
  secondary:
    'border border-violet-400/30 bg-violet-500/20 text-violet-100 shadow-control hover:border-violet-400/50 hover:bg-violet-500/30 focus-visible:ring-violet-400/45 disabled:opacity-45',
  outline:
    'border border-white/12 bg-[#131D33] text-slate-100 shadow-control hover:border-cyan-400/40 hover:bg-[#192642] focus-visible:ring-cyan-400/40 disabled:bg-[#0D1526] disabled:text-slate-500',
  danger:
    'border border-rose-400/30 bg-rose-500/20 text-rose-200 shadow-control hover:bg-rose-500/30 hover:text-white focus-visible:ring-rose-400/45 disabled:opacity-45',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8.5 gap-1.5 px-3.5 text-caption',
  md: 'h-10 gap-2 px-4 text-body',
  lg: 'h-11.5 gap-2 px-5.5 text-body',
};

/**
 * Quiet-futuristic action button supporting electric cyan primary, subtle violet secondary,
 * dark graphite outline, and semantic danger variants.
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
        'active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#060B18]',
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
