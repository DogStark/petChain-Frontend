'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

export type VetSortOption = 'distance' | 'rating' | 'availability';

export interface VetSearchFilterState {
  specialty: string;
  language: string;
  acceptsNewPatients: boolean;
  availableThisWeek: boolean;
  sortBy: VetSortOption;
}

export const DEFAULT_VET_SEARCH_FILTERS: VetSearchFilterState = {
  specialty: '',
  language: '',
  acceptsNewPatients: false,
  availableThisWeek: false,
  sortBy: 'distance',
};

const SORT_OPTIONS: { value: VetSortOption; label: string }[] = [
  { value: 'distance', label: 'Distance' },
  { value: 'rating', label: 'Rating' },
  { value: 'availability', label: 'Availability' },
];

const SPECIALTY_OPTIONS = [
  'General Practice',
  'Surgery',
  'Dentistry',
  'Dermatology',
  'Cardiology',
  'Oncology',
  'Exotics',
  'Emergency',
];

const LANGUAGE_OPTIONS = [
  'English',
  'Spanish',
  'French',
  'German',
  'Portuguese',
  'Mandarin',
  'Arabic',
];

export function parseVetSearchFilters(
  params: URLSearchParams | ReadonlyURLSearchParamsLike
): VetSearchFilterState {
  const sortParam = params.get('sort');
  const sortBy: VetSortOption =
    sortParam === 'rating' || sortParam === 'availability' ? sortParam : 'distance';

  return {
    specialty: params.get('specialty') ?? '',
    language: params.get('language') ?? '',
    acceptsNewPatients: params.get('acceptsNewPatients') === 'true',
    availableThisWeek: params.get('availableThisWeek') === 'true',
    sortBy,
  };
}

interface ReadonlyURLSearchParamsLike {
  get(name: string): string | null;
}

export function buildVetSearchQuery(filters: VetSearchFilterState): string {
  const params = new URLSearchParams();
  if (filters.specialty) params.set('specialty', filters.specialty);
  if (filters.language) params.set('language', filters.language);
  if (filters.acceptsNewPatients) params.set('acceptsNewPatients', 'true');
  if (filters.availableThisWeek) params.set('availableThisWeek', 'true');
  if (filters.sortBy && filters.sortBy !== 'distance') params.set('sort', filters.sortBy);
  return params.toString();
}

export interface VetSearchFiltersProps {
  value?: VetSearchFilterState;
  onChange?: (filters: VetSearchFilterState) => void;
  className?: string;
}

export default function VetSearchFilters({
  value,
  onChange,
  className = '',
}: VetSearchFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlFilters = useMemo(
    () => parseVetSearchFilters(searchParams),
    [searchParams]
  );

  const [filters, setFilters] = useState<VetSearchFilterState>(
    value ?? urlFilters
  );

  useEffect(() => {
    if (!value) {
      setFilters(urlFilters);
    }
  }, [urlFilters, value]);

  const updateFilters = (next: VetSearchFilterState) => {
    setFilters(next);
    onChange?.(next);

    const query = buildVetSearchQuery(next);
    const basePath = window.location.pathname;
    const nextUrl = query ? `${basePath}?${query}` : basePath;
    router.replace(nextUrl, { scroll: false });
  };

  const handleReset = () => {
    updateFilters(DEFAULT_VET_SEARCH_FILTERS);
  };

  const hasActiveFilters =
    filters.specialty !== '' ||
    filters.language !== '' ||
    filters.acceptsNewPatients ||
    filters.availableThisWeek ||
    filters.sortBy !== 'distance';

  return (
    <div
      className={`flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4 ${className}`}
      role="search"
      aria-label="Search veterinarians"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="vet-specialty"
            className="text-sm font-medium text-gray-700"
          >
            Specialty
          </label>
          <select
            id="vet-specialty"
            value={filters.specialty}
            onChange={(e) =>
              updateFilters({ ...filters, specialty: e.target.value })
            }
            className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">All specialties</option>
            {SPECIALTY_OPTIONS.map((specialty) => (
              <option key={specialty} value={specialty}>
                {specialty}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="vet-language"
            className="text-sm font-medium text-gray-700"
          >
            Language
          </label>
          <select
            id="vet-language"
            value={filters.language}
            onChange={(e) =>
              updateFilters({ ...filters, language: e.target.value })
            }
            className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">Any language</option>
            {LANGUAGE_OPTIONS.map((language) => (
              <option key={language} value={language}>
                {language}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1">
          <label
            htmlFor="vet-sort"
            className="text-sm font-medium text-gray-700"
          >
            Sort by
          </label>
          <select
            id="vet-sort"
            value={filters.sortBy}
            onChange={(e) =>
              updateFilters({
                ...filters,
                sortBy: e.target.value as VetSortOption,
              })
            }
            className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col justify-end gap-2">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={filters.acceptsNewPatients}
              onChange={(e) =>
                updateFilters({
                  ...filters,
                  acceptsNewPatients: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            Accepts new patients
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={filters.availableThisWeek}
              onChange={(e) =>
                updateFilters({
                  ...filters,
                  availableThisWeek: e.target.checked,
                })
              }
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            Available this week
          </label>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleReset}
            className="text-sm font-medium text-blue-600 hover:text-blue-700"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
