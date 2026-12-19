import { useCallback, useEffect, useRef, useState } from 'react';

export type DashboardDataSource = 'live' | 'cached' | 'blockchain';

export interface DashboardFreshness {
  lastUpdated: Date | null;
  source: DashboardDataSource;
  isStale: boolean;
}

const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export interface UseDashboardDataOptions<T> {
  fetcher: () => Promise<T>;
  source?: DashboardDataSource;
  /** Optional polling interval in ms. */
  refreshInterval?: number;
  /** Whether to fetch immediately on mount. Defaults to true. */
  immediate?: boolean;
}

export interface UseDashboardDataResult<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  freshness: DashboardFreshness;
  refresh: () => Promise<void>;
}

/**
 * Fetches dashboard summary data and tracks freshness metadata so cards can
 * display a "last updated" timestamp, a stale-data indicator (>24h old), and
 * the data source (live, cached, blockchain).
 */
export function useDashboardData<T>({
  fetcher,
  source = 'live',
  refreshInterval,
  immediate = true,
}: UseDashboardDataOptions<T>): UseDashboardDataResult<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(immediate);
  const [error, setError] = useState<Error | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [isStale, setIsStale] = useState<boolean>(false);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetcherRef.current();
      if (!mountedRef.current) return;
      setData(result);
      setError(null);
      const now = new Date();
      setLastUpdated(now);
      setIsStale(false);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (immediate) {
      void refresh();
    }
  }, [immediate, refresh]);

  useEffect(() => {
    if (!refreshInterval || refreshInterval <= 0) return;
    const id = setInterval(() => {
      void refresh();
    }, refreshInterval);
    return () => clearInterval(id);
  }, [refreshInterval, refresh]);

  // Re-evaluate staleness periodically so the indicator appears once data ages
  // past the 24h threshold without requiring a new fetch.
  useEffect(() => {
    if (!lastUpdated) {
      setIsStale(false);
      return;
    }
    const check = () => {
      setIsStale(Date.now() - lastUpdated.getTime() > STALE_THRESHOLD_MS);
    };
    check();
    const id = setInterval(check, 60 * 1000);
    return () => clearInterval(id);
  }, [lastUpdated]);

  return {
    data,
    loading,
    error,
    freshness: { lastUpdated, source, isStale },
    refresh,
  };
}

export default useDashboardData;
