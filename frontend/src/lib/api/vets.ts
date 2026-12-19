import { apiClient } from '@/lib/api-client';

export type VetSortOption = 'distance' | 'rating' | 'availability';

export interface VetSearchFilters {
  specialty?: string;
  language?: string;
  acceptsNewPatients?: boolean;
  availableThisWeek?: boolean;
  sortBy?: VetSortOption;
  clinicId?: string;
  query?: string;
}

export interface VetAvailabilitySlot {
  start: string;
  end: string;
}

export interface VetSearchResult {
  id: string;
  name: string;
  specialty: string;
  languages: string[];
  rating: number;
  distanceKm?: number;
  acceptsNewPatients: boolean;
  nextAvailableSlot?: VetAvailabilitySlot | null;
  clinicId?: string;
  avatarUrl?: string;
}

export interface VetSearchResponse {
  results: VetSearchResult[];
  total: number;
}

const FILTER_QUERY_KEYS: Record<keyof VetSearchFilters, string> = {
  specialty: 'specialty',
  language: 'language',
  acceptsNewPatients: 'acceptsNewPatients',
  availableThisWeek: 'availableThisWeek',
  sortBy: 'sortBy',
  clinicId: 'clinicId',
  query: 'q',
};

/**
 * Serialize vet search filters into URLSearchParams so filter state can be
 * persisted in the URL for shareable links.
 */
export function vetFiltersToSearchParams(filters: VetSearchFilters): URLSearchParams {
  const params = new URLSearchParams();

  (Object.keys(FILTER_QUERY_KEYS) as Array<keyof VetSearchFilters>).forEach((key) => {
    const value = filters[key];
    if (value === undefined || value === null || value === '') {
      return;
    }
    params.set(FILTER_QUERY_KEYS[key], String(value));
  });

  return params;
}

/**
 * Parse vet search filters from URLSearchParams (e.g. from the current URL).
 */
export function vetFiltersFromSearchParams(params: URLSearchParams): VetSearchFilters {
  const filters: VetSearchFilters = {};

  const specialty = params.get(FILTER_QUERY_KEYS.specialty);
  if (specialty) filters.specialty = specialty;

  const language = params.get(FILTER_QUERY_KEYS.language);
  if (language) filters.language = language;

  const acceptsNewPatients = params.get(FILTER_QUERY_KEYS.acceptsNewPatients);
  if (acceptsNewPatients === 'true') filters.acceptsNewPatients = true;
  else if (acceptsNewPatients === 'false') filters.acceptsNewPatients = false;

  const availableThisWeek = params.get(FILTER_QUERY_KEYS.availableThisWeek);
  if (availableThisWeek === 'true') filters.availableThisWeek = true;
  else if (availableThisWeek === 'false') filters.availableThisWeek = false;

  const sortBy = params.get(FILTER_QUERY_KEYS.sortBy);
  if (sortBy === 'distance' || sortBy === 'rating' || sortBy === 'availability') {
    filters.sortBy = sortBy;
  }

  const clinicId = params.get(FILTER_QUERY_KEYS.clinicId);
  if (clinicId) filters.clinicId = clinicId;

  const query = params.get(FILTER_QUERY_KEYS.query);
  if (query) filters.query = query;

  return filters;
}

/**
 * Search veterinarians with filters for specialty, language, new-patient
 * acceptance, and availability this week. Results are sorted by distance,
 * rating, or availability and include the next available appointment slot.
 */
export async function searchVets(filters: VetSearchFilters = {}): Promise<VetSearchResponse> {
  const params = vetFiltersToSearchParams(filters);
  const queryString = params.toString();
  const endpoint = queryString ? `/vets/search?${queryString}` : '/vets/search';

  return apiClient.get<VetSearchResponse>(endpoint);
}
