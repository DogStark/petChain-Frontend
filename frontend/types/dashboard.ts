export type DataSource = 'live' | 'cached' | 'blockchain' | string;

export interface DataFreshness {
  /** ISO timestamp of the last successful data fetch */
  lastUpdated: string;
  /** Where the data came from (e.g. live, cached, blockchain) */
  source: DataSource;
}

export interface DashboardSummary extends DataFreshness {
  id: string;
  title: string;
  value: string | number;
  /** Optional secondary metric or description */
  subtitle?: string;
}

/** Threshold in milliseconds after which data is considered stale (24 hours). */
export const STALE_DATA_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export function isStale(lastUpdated: string, now: number = Date.now()): boolean {
  const updatedAt = new Date(lastUpdated).getTime();
  if (Number.isNaN(updatedAt)) return true;
  return now - updatedAt > STALE_DATA_THRESHOLD_MS;
}
