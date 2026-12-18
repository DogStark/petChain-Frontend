import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface ClinicFavorite {
  clinicId: string;
  favoritedAt: string;
}

export interface ClinicFavoritesResponse {
  favorites: ClinicFavorite[];
}

export interface ToggleClinicFavoritePayload {
  clinicId: string;
  favorite: boolean;
}

export interface UseClinicFavoritesOptions {
  /** Base URL for the favorites API. Defaults to '/api'. */
  apiBaseUrl?: string;
  /** Optional initial favorites to render before the backend responds. */
  initialFavorites?: string[];
}

export interface UseClinicFavoritesResult {
  favoriteIds: string[];
  isLoading: boolean;
  error: Error | null;
  isFavorite: (clinicId: string) => boolean;
  toggleFavorite: (clinicId: string) => Promise<void>;
  refresh: () => Promise<void>;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function useClinicFavorites(
  options: UseClinicFavoritesOptions = {},
): UseClinicFavoritesResult {
  const { apiBaseUrl = '/api', initialFavorites = [] } = options;

  const [favoriteIds, setFavoriteIds] = useState<string[]>(() =>
    Array.from(new Set(initialFavorites)),
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<Error | null>(null);

  const favoriteIdsRef = useRef<string[]>(favoriteIds);
  favoriteIdsRef.current = favoriteIds;

  const pendingRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await requestJson<ClinicFavoritesResponse>(
        `${apiBaseUrl}/clinics/favorites`,
        { method: 'GET' },
      );
      const ids = Array.isArray(data?.favorites)
        ? data.favorites.map((favorite) => favorite.clinicId)
        : [];
      setFavoriteIds(Array.from(new Set(ids)));
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to load favorites'));
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const isFavorite = useCallback(
    (clinicId: string) => favoriteIdsRef.current.includes(clinicId),
    [],
  );

  const toggleFavorite = useCallback(
    async (clinicId: string) => {
      if (pendingRef.current.has(clinicId)) {
        return;
      }

      const wasFavorite = favoriteIdsRef.current.includes(clinicId);
      const nextFavorite = !wasFavorite;
      const previousIds = favoriteIdsRef.current;

      pendingRef.current.add(clinicId);
      setError(null);

      // Optimistic update
      setFavoriteIds((current) =>
        nextFavorite
          ? Array.from(new Set([...current, clinicId]))
          : current.filter((id) => id !== clinicId),
      );

      const payload: ToggleClinicFavoritePayload = {
        clinicId,
        favorite: nextFavorite,
      };

      try {
        await requestJson<ClinicFavorite | void>(
          `${apiBaseUrl}/clinics/${encodeURIComponent(clinicId)}/favorite`,
          {
            method: nextFavorite ? 'POST' : 'DELETE',
            body: JSON.stringify(payload),
          },
        );
      } catch (err) {
        // Rollback on failure
        setFavoriteIds(previousIds);
        setError(err instanceof Error ? err : new Error('Failed to sync favorite'));
      } finally {
        pendingRef.current.delete(clinicId);
      }
    },
    [apiBaseUrl],
  );

  return useMemo(
    () => ({
      favoriteIds,
      isLoading,
      error,
      isFavorite,
      toggleFavorite,
      refresh,
    }),
    [favoriteIds, isLoading, error, isFavorite, toggleFavorite, refresh],
  );
}

export default useClinicFavorites;
