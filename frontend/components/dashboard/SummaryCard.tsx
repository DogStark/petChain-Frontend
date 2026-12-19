'use client';

import { useState } from 'react';

export type DataSource = 'live' | 'cached' | 'blockchain';

interface SummaryCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  lastUpdated?: string | Date | null;
  source?: DataSource;
  icon?: React.ReactNode;
}

const STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

const SOURCE_LABELS: Record<DataSource, string> = {
  live: 'Live data',
  cached: 'Cached data',
  blockchain: 'Blockchain data',
};

function formatTimestamp(date: Date): string {
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function SummaryCard({
  title,
  value,
  subtitle,
  lastUpdated,
  source = 'live',
  icon,
}: SummaryCardProps) {
  const [showSource, setShowSource] = useState(false);

  const updatedDate = lastUpdated ? new Date(lastUpdated) : null;
  const isValidDate = updatedDate !== null && !isNaN(updatedDate.getTime());
  const isStale =
    isValidDate && Date.now() - updatedDate.getTime() > STALE_THRESHOLD_MS;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          {icon && <span className="text-gray-500">{icon}</span>}
          <h3 className="text-sm font-medium text-gray-600">{title}</h3>
        </div>
        {isStale && (
          <div className="relative">
            <button
              type="button"
              aria-label="Stale data indicator"
              className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
              onClick={() => setShowSource((prev) => !prev)}
              onMouseEnter={() => setShowSource(true)}
              onMouseLeave={() => setShowSource(false)}
              onFocus={() => setShowSource(true)}
              onBlur={() => setShowSource(false)}
            >
              <span aria-hidden="true">⚠</span>
              Stale
            </button>
            {showSource && (
              <div
                role="tooltip"
                className="absolute right-0 z-10 mt-1 w-max rounded-md bg-gray-900 px-2 py-1 text-xs text-white shadow-lg"
              >
                Source: {SOURCE_LABELS[source]}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-2 text-2xl font-semibold text-gray-900">{value}</div>
      {subtitle && <p className="mt-1 text-xs text-gray-500">{subtitle}</p>}

      <div className="mt-3 flex items-center justify-between text-xs text-gray-400">
        <span>
          {isValidDate
            ? `Last updated: ${formatTimestamp(updatedDate)}`
            : 'Last updated: —'}
        </span>
        <span className="capitalize">{source}</span>
      </div>
    </div>
  );
}
