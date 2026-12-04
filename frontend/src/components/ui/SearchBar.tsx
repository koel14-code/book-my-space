import { Search, X } from 'lucide-react';
import { useId } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';

export interface SearchBarProps {
  /** Controlled search query value. */
  value: string;
  /** Change handler called with the updated search string. */
  onChange: (value: string) => void;
  /** Optional callback invoked when the user presses Enter in the search input. */
  onSubmit?: (value: string) => void;
  /** Optional callback invoked when the clear control is triggered. */
  onClear?: () => void;
  /** Input placeholder copy. */
  placeholder?: string;
  /** Accessible label read by screen readers. */
  ariaLabel?: string;
  /** Disables the input and clear button. */
  disabled?: boolean;
  /** Additional wrapper classes. */
  className?: string;
}

/**
 * Accessible search input with leading icon and one-click clear button.
 */
export function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder = 'Search spaces by name, building, or facility...',
  ariaLabel = 'Search',
  disabled = false,
  className = '',
}: SearchBarProps) {
  const inputId = useId();
  const hasValue = value.length > 0;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.value);
  };

  const handleClear = () => {
    onChange('');
    onClear?.();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && hasValue && !disabled) {
      handleClear();
    } else if (event.key === 'Enter' && !disabled && onSubmit) {
      onSubmit(value);
    }
  };

  return (
    <div className={['relative w-full', className].filter(Boolean).join(' ')}>
      <label htmlFor={inputId} className="sr-only">
        {ariaLabel}
      </label>
      <Search
        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-primary/80"
        aria-hidden="true"
      />
      <input
        id={inputId}
        type="search"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        className={[
          'h-11 w-full rounded-control border border-border bg-white pr-10 pl-10 text-body text-navy shadow-control transition-colors ease-ui',
          'placeholder:text-muted',
          'focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20',
          'disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted',
          '[&::-webkit-search-cancel-button]:appearance-none',
        ].join(' ')}
      />
      {hasValue && !disabled && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear search"
          className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-blue-50 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
