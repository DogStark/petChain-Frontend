import React from 'react';
import { useClinicFavorites } from '../hooks/useClinicFavorites';

export interface ClinicFavoriteButtonProps {
  clinicId: string;
  /** Optional externally managed favorite state (e.g. from a shared hook instance). */
  isFavorite?: boolean;
  /** Optional externally managed toggle handler. */
  onToggle?: (clinicId: string) => void | Promise<void>;
  /** Visual variant for card vs. detail usage. */
  variant?: 'card' | 'detail';
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

export function ClinicFavoriteButton({
  clinicId,
  isFavorite: isFavoriteProp,
  onToggle,
  variant = 'card',
  className,
  disabled = false,
  'aria-label': ariaLabel,
}: ClinicFavoriteButtonProps) {
  const favorites = useClinicFavorites();

  const controlled = typeof isFavoriteProp === 'boolean';
  const favorite = controlled ? isFavoriteProp : favorites.isFavorite(clinicId);

  const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();

    if (disabled) {
      return;
    }

    if (onToggle) {
      await onToggle(clinicId);
      return;
    }

    await favorites.toggleFavorite(clinicId);
  };

  const sizeClass = variant === 'detail' ? 'h-8 w-8' : 'h-6 w-6';
  const label =
    ariaLabel ?? (favorite ? 'Remove clinic from favorites' : 'Add clinic to favorites');

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={favorite}
      title={label}
      className={[
        'inline-flex items-center justify-center rounded-full transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
        favorite ? 'text-red-500' : 'text-gray-400 hover:text-red-500',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <svg
        className={sizeClass}
        viewBox="0 0 24 24"
        fill={favorite ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
      </svg>
    </button>
  );
}

export default ClinicFavoriteButton;
