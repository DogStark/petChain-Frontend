import { useCallback, useEffect, useMemo, useState } from 'react';

export interface ActivityLogEntry {
  id: string;
  eventType: string;
  actor: string;
  actorType: 'user' | 'system';
  resource: string;
  timestamp: string;
  description?: string;
}

interface ActivityLogTableProps {
  entries: ActivityLogEntry[];
  pageSize?: number;
}

interface FilterState {
  eventType: string;
  actorType: string;
  resource: string;
  dateFrom: string;
  dateTo: string;
  search: string;
}

const DEFAULT_FILTERS: FilterState = {
  eventType: '',
  actorType: '',
  resource: '',
  dateFrom: '',
  dateTo: '',
  search: '',
};

function readFiltersFromUrl(): FilterState {
  if (typeof window === 'undefined') return DEFAULT_FILTERS;
  const params = new URLSearchParams(window.location.search);
  return {
    eventType: params.get('eventType') ?? '',
    actorType: params.get('actorType') ?? '',
    resource: params.get('resource') ?? '',
    dateFrom: params.get('dateFrom') ?? '',
    dateTo: params.get('dateTo') ?? '',
    search: params.get('search') ?? '',
  };
}

function writeFiltersToUrl(filters: FilterState) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams();
  (Object.keys(filters) as (keyof FilterState)[]).forEach((key) => {
    if (filters[key]) params.set(key, filters[key]);
  });
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ''}`;
  window.history.replaceState(null, '', url);
}

function escapeCsv(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export default function ActivityLogTable({ entries, pageSize = 25 }: ActivityLogTableProps) {
  const [filters, setFilters] = useState<FilterState>(() => readFiltersFromUrl());
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [currentCursor, setCurrentCursor] = useState<string | null>(null);

  useEffect(() => {
    writeFiltersToUrl(filters);
  }, [filters]);

  const updateFilter = useCallback((key: keyof FilterState, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setCursorStack([]);
    setCurrentCursor(null);
  }, []);

  const filteredEntries = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filters.eventType && entry.eventType !== filters.eventType) return false;
      if (filters.actorType && entry.actorType !== filters.actorType) return false;
      if (filters.resource && entry.resource !== filters.resource) return false;
      if (filters.dateFrom && new Date(entry.timestamp) < new Date(filters.dateFrom)) return false;
      if (filters.dateTo && new Date(entry.timestamp) > new Date(`${filters.dateTo}T23:59:59.999Z`)) return false;
      if (search) {
        const haystack = `${entry.eventType} ${entry.actor} ${entry.resource} ${entry.description ?? ''}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
  }, [entries, filters]);

  const startIndex = useMemo(() => {
    if (!currentCursor) return 0;
    const idx = filteredEntries.findIndex((entry) => entry.id === currentCursor);
    return idx >= 0 ? idx : 0;
  }, [filteredEntries, currentCursor]);

  const pageEntries = filteredEntries.slice(startIndex, startIndex + pageSize);
  const hasNextPage = startIndex + pageSize < filteredEntries.length;
  const hasPrevPage = cursorStack.length > 0;

  const handleNextPage = () => {
    if (!hasNextPage) return;
    const nextCursor = pageEntries[pageEntries.length - 1]?.id ?? null;
    if (!nextCursor) return;
    setCursorStack((prev) => [...prev, currentCursor ?? '']);
    setCurrentCursor(nextCursor);
  };

  const handlePrevPage = () => {
    if (!hasPrevPage) return;
    const prevCursor = cursorStack[cursorStack.length - 1];
    setCursorStack((prev) => prev.slice(0, -1));
    setCurrentCursor(prevCursor || null);
  };

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Event Type', 'Actor', 'Actor Type', 'Resource', 'Description'];
    const rows = filteredEntries.map((entry) => [
      entry.timestamp,
      entry.eventType,
      entry.actor,
      entry.actorType,
      entry.resource,
      entry.description ?? '',
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => escapeCsv(String(cell))).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'activity-log.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const eventTypes = useMemo(() => Array.from(new Set(entries.map((e) => e.eventType))).sort(), [entries]);
  const resources = useMemo(() => Array.from(new Set(entries.map((e) => e.resource))).sort(), [entries]);

  return (
    <div className="activity-log-table">
      <div className="activity-log-filters">
        <input
          type="search"
          placeholder="Search activity log..."
          value={filters.search}
          onChange={(e) => updateFilter('search', e.target.value)}
          aria-label="Search activity log"
        />
        <select
          value={filters.eventType}
          onChange={(e) => updateFilter('eventType', e.target.value)}
          aria-label="Filter by event type"
        >
          <option value="">All event types</option>
          {eventTypes.map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
        </select>
        <select
          value={filters.actorType}
          onChange={(e) => updateFilter('actorType', e.target.value)}
          aria-label="Filter by actor"
        >
          <option value="">All actors</option>
          <option value="user">User</option>
          <option value="system">System</option>
        </select>
        <select
          value={filters.resource}
          onChange={(e) => updateFilter('resource', e.target.value)}
          aria-label="Filter by resource"
        >
          <option value="">All resources</option>
          {resources.map((resource) => (
            <option key={resource} value={resource}>{resource}</option>
          ))}
        </select>
        <input
          type="date"
          value={filters.dateFrom}
          onChange={(e) => updateFilter('dateFrom', e.target.value)}
          aria-label="From date"
        />
        <input
          type="date"
          value={filters.dateTo}
          onChange={(e) => updateFilter('dateTo', e.target.value)}
          aria-label="To date"
        />
        <button type="button" onClick={handleExportCsv}>
          Export CSV
        </button>
      </div>

      <table>
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Event Type</th>
            <th>Actor</th>
            <th>Resource</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {pageEntries.length === 0 ? (
            <tr>
              <td colSpan={5}>No activity found.</td>
            </tr>
          ) : (
            pageEntries.map((entry) => (
              <tr key={entry.id}>
                <td>{new Date(entry.timestamp).toLocaleString()}</td>
                <td>{entry.eventType}</td>
                <td>{entry.actor} ({entry.actorType})</td>
                <td>{entry.resource}</td>
                <td>{entry.description ?? ''}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>

      <div className="activity-log-pagination">
        <button type="button" onClick={handlePrevPage} disabled={!hasPrevPage}>
          Previous
        </button>
        <span>
          Showing {filteredEntries.length === 0 ? 0 : startIndex + 1}–{Math.min(startIndex + pageSize, filteredEntries.length)} of {filteredEntries.length}
        </span>
        <button type="button" onClick={handleNextPage} disabled={!hasNextPage}>
          Next
        </button>
      </div>
    </div>
  );
}
