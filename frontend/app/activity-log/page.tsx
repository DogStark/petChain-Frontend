"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

const PAGE_SIZE = 25;

type ActorType = "all" | "user" | "system";

export interface ActivityLogEntry {
  id: string;
  eventType: string;
  actor: string;
  actorType: "user" | "system";
  resource: string;
  timestamp: string;
  description?: string;
}

interface ActivityLogResponse {
  entries: ActivityLogEntry[];
  nextCursor: string | null;
}

interface Filters {
  eventType: string;
  actorType: ActorType;
  resource: string;
  from: string;
  to: string;
  search: string;
}

const EMPTY_FILTERS: Filters = {
  eventType: "",
  actorType: "all",
  resource: "",
  from: "",
  to: "",
  search: "",
};

function filtersFromParams(params: URLSearchParams): Filters {
  const actorType = params.get("actorType");
  return {
    eventType: params.get("eventType") ?? "",
    actorType: actorType === "user" || actorType === "system" ? actorType : "all",
    resource: params.get("resource") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    search: params.get("search") ?? "",
  };
}

function filtersToParams(filters: Filters, cursor: string | null): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.eventType) params.set("eventType", filters.eventType);
  if (filters.actorType !== "all") params.set("actorType", filters.actorType);
  if (filters.resource) params.set("resource", filters.resource);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.search) params.set("search", filters.search);
  if (cursor) params.set("cursor", cursor);
  return params;
}

function escapeCsvValue(value: string): string {
  if (/[",\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function entriesToCsv(entries: ActivityLogEntry[]): string {
  const header = ["Timestamp", "Event Type", "Actor", "Actor Type", "Resource", "Description"];
  const rows = entries.map((entry) =>
    [
      entry.timestamp,
      entry.eventType,
      entry.actor,
      entry.actorType,
      entry.resource,
      entry.description ?? "",
    ]
      .map((value) => escapeCsvValue(String(value)))
      .join(",")
  );
  return [header.join(","), ...rows].join("\n");
}

export default function ActivityLogPage() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [filters, setFilters] = useState<Filters>(() => filtersFromParams(searchParams));
  const [cursor, setCursor] = useState<string | null>(searchParams.get("cursor"));
  const [cursorStack, setCursorStack] = useState<Array<string | null>>([]);
  const [entries, setEntries] = useState<ActivityLogEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const updateUrl = useCallback(
    (nextFilters: Filters, nextCursor: string | null) => {
      const params = filtersToParams(nextFilters, nextCursor);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router]
  );

  const fetchEntries = useCallback(
    async (activeFilters: Filters, activeCursor: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const params = filtersToParams(activeFilters, activeCursor);
        params.set("limit", String(PAGE_SIZE));
        const response = await fetch(`/api/activity-log?${params.toString()}`);
        if (!response.ok) {
          throw new Error(`Failed to load activity log (${response.status})`);
        }
        const data: ActivityLogResponse = await response.json();
        setEntries(data.entries ?? []);
        setNextCursor(data.nextCursor ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load activity log");
        setEntries([]);
        setNextCursor(null);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchEntries(filters, cursor);
  }, [fetchEntries, filters, cursor]);

  const applyFilters = (nextFilters: Filters) => {
    setFilters(nextFilters);
    setCursor(null);
    setCursorStack([]);
    updateUrl(nextFilters, null);
  };

  const handleFilterChange = (key: keyof Filters, value: string) => {
    applyFilters({ ...filters, [key]: value });
  };

  const handleNextPage = () => {
    if (!nextCursor) return;
    setCursorStack((stack) => [...stack, cursor]);
    setCursor(nextCursor);
    updateUrl(filters, nextCursor);
  };

  const handlePreviousPage = () => {
    if (cursorStack.length === 0) return;
    const previousCursor = cursorStack[cursorStack.length - 1];
    setCursorStack((stack) => stack.slice(0, -1));
    setCursor(previousCursor);
    updateUrl(filters, previousCursor);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const params = filtersToParams(filters, null);
      params.set("limit", "1000");
      const response = await fetch(`/api/activity-log?${params.toString()}`);
      if (!response.ok) {
        throw new Error(`Failed to export activity log (${response.status})`);
      }
      const data: ActivityLogResponse = await response.json();
      const csv = entriesToCsv(data.entries ?? []);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "activity-log.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export activity log");
    } finally {
      setExporting(false);
    }
  };

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        filters.eventType ||
          filters.resource ||
          filters.from ||
          filters.to ||
          filters.search ||
          filters.actorType !== "all"
      ),
    [filters]
  );

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Activity Log</h1>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={exporting || loading}
          className="rounded-md border px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {exporting ? "Exporting..." : "Export CSV"}
        </button>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>Search</span>
          <input
            type="search"
            value={filters.search}
            onChange={(e) => handleFilterChange("search", e.target.value)}
            placeholder="Search activity log..."
            className="rounded-md border px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>Event Type</span>
          <input
            type="text"
            value={filters.eventType}
            onChange={(e) => handleFilterChange("eventType", e.target.value)}
            placeholder="e.g. user.login"
            className="rounded-md border px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>Actor</span>
          <select
            value={filters.actorType}
            onChange={(e) => handleFilterChange("actorType", e.target.value)}
            className="rounded-md border px-3 py-2"
          >
            <option value="all">All</option>
            <option value="user">User</option>
            <option value="system">System</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>Affected Resource</span>
          <input
            type="text"
            value={filters.resource}
            onChange={(e) => handleFilterChange("resource", e.target.value)}
            placeholder="e.g. project:123"
            className="rounded-md border px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>From</span>
          <input
            type="date"
            value={filters.from}
            onChange={(e) => handleFilterChange("from", e.target.value)}
            className="rounded-md border px-3 py-2"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>To</span>
          <input
            type="date"
            value={filters.to}
            onChange={(e) => handleFilterChange("to", e.target.value)}
            className="rounded-md border px-3 py-2"
          />
        </label>
      </div>

      {hasActiveFilters && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => applyFilters(EMPTY_FILTERS)}
            className="text-sm underline"
          >
            Clear filters
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-4 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-gray-50">
            <tr>
              <th className="px-4 py-2">Timestamp</th>
              <th className="px-4 py-2">Event Type</th>
              <th className="px-4 py-2">Actor</th>
              <th className="px-4 py-2">Resource</th>
              <th className="px-4 py-2">Description</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  Loading...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-500">
                  No activity found.
                </td>
              </tr>
            ) : (
              entries.map((entry) => (
                <tr key={entry.id} className="border-b last:border-b-0">
                  <td className="px-4 py-2 whitespace-nowrap">{entry.timestamp}</td>
                  <td className="px-4 py-2">{entry.eventType}</td>
                  <td className="px-4 py-2">
                    {entry.actor}{" "}
                    <span className="text-xs text-gray-500">({entry.actorType})</span>
                  </td>
                  <td className="px-4 py-2">{entry.resource}</td>
                  <td className="px-4 py-2">{entry.description}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          onClick={handlePreviousPage}
          disabled={cursorStack.length === 0 || loading}
          className="rounded-md border px-4 py-2 text-sm disabled:opacity-50"
        >
          Previous
        </button>
        <span className="text-sm text-gray-500">Showing up to {PAGE_SIZE} entries per page</span>
        <button
          type="button"
          onClick={handleNextPage}
          disabled={!nextCursor || loading}
          className="rounded-md border px-4 py-2 text-sm disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  );
}
