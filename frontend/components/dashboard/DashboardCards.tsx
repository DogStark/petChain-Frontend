'use client';

import { useEffect, useState } from 'react';

export type DataSource = 'live' | 'cached' | 'blockchain';

export interface DashboardCard {
  id: string;
  title: string;
  value: string | number;
  subtitle?: string;
  lastUpdated?: string | Date;
  source?: DataSource;
}

interface DashboardCardsProps {
  cards: DashboardCard[];
  /** Timestamp of the most recent successful data fetch. */
  lastFetchedAt?: string | Date;
  /** Source of the data currently displayed. */
  source?: DataSource;
}

const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

const SOURCE_LABELS: Record<DataSource, string> = {
  live: 'Live data',
  cached: 'Cached data',
  blockchain: 'Blockchain data',
};

function toDate(value?: string | Date): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatTimestamp(date: Date): string {
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function isStale(date: Date | null): boolean {
  if (!date) return false;
  return Date.now() - date.getTime() > STALE_THRESHOLD_MS;
}

export default function DashboardCards({
  cards,
  lastFetchedAt,
  source = 'live',
}: DashboardCardsProps) {
  const [now, setNow] = useState<number>(() => Date.now());

  // Re-evaluate staleness periodically so the indicator appears without a refetch.
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => {
        const updated = toDate(card.lastUpdated ?? lastFetchedAt);
        const cardSource = card.source ?? source;
        const stale = updated ? now - updated.getTime() > STALE_THRESHOLD_MS : false;

        return (
          <div
            key={card.id}
            className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-medium text-gray-600">{card.title}</h3>
              {stale && (
                <span
                  className="group relative inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
                  title={`${SOURCE_LABELS[cardSource]} — data is more than 24 hours old`}
                  aria-label={`Stale data. Source: ${SOURCE_LABELS[cardSource]}`}
                  tabIndex={0}
                >
                  <span aria-hidden="true">⚠</span>
                  Stale
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute right-0 top-full z-10 mt-1 hidden w-max max-w-xs rounded-md bg-gray-900 px-2 py-1 text-xs text-white shadow-lg group-hover:block group-focus:block"
                  >
                    Source: {SOURCE_LABELS[cardSource]}
                  </span>
                </span>
              )}
            </div>

            <p className="mt-2 text-2xl font-semibold text-gray-900">{card.value}</p>

            {card.subtitle && (
              <p className="mt-1 text-xs text-gray-500">{card.subtitle}</p>
            )}

            <p className="mt-3 text-xs text-gray-400">
              {updated
                ? `Last updated ${formatTimestamp(updated)}`
                : 'Last updated unavailable'}
            </p>
          </div>
        );
      })}
    </div>
  );
}
