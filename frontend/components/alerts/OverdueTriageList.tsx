"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

export interface OverdueCareItem {
  id: string;
  petId: string;
  petName: string;
  title: string;
  dueDate: string;
  kind?: string;
}

interface OverdueTriageListProps {
  items?: OverdueCareItem[];
  onChanged?: () => void;
}

function formatDueDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function OverdueTriageList({
  items: initialItems,
  onChanged,
}: OverdueTriageListProps) {
  const [items, setItems] = useState<OverdueCareItem[]>(initialItems ?? []);
  const [loading, setLoading] = useState(!initialItems);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dismissingId, setDismissingId] = useState<string | null>(null);
  const [dismissReason, setDismissReason] = useState("");
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState("");

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/care/overdue");
      if (!res.ok) throw new Error("Failed to load overdue care tasks");
      const data = await res.json();
      const list: OverdueCareItem[] = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
          ? data.items
          : [];
      setItems(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overdue care tasks");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialItems) {
      void loadItems();
    }
  }, [initialItems, loadItems]);

  const removeItem = useCallback(
    (id: string) => {
      setItems((prev) => prev.filter((item) => item.id !== id));
      onChanged?.();
    },
    [onChanged],
  );

  const handleRecordDone = useCallback(
    async (item: OverdueCareItem) => {
      setBusyId(item.id);
      setError(null);
      try {
        const res = await apiFetch(`/api/care/${item.id}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ completedAt: new Date().toISOString() }),
        });
        if (!res.ok) throw new Error("Failed to record task as done");
        removeItem(item.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to record task as done");
      } finally {
        setBusyId(null);
      }
    },
    [removeItem],
  );

  const openDismiss = useCallback((item: OverdueCareItem) => {
    setDismissingId(item.id);
    setDismissReason("");
    setReschedulingId(null);
  }, []);

  const submitDismiss = useCallback(
    async (item: OverdueCareItem) => {
      const reason = dismissReason.trim();
      if (!reason) {
        setError("A reason is required to dismiss an overdue task.");
        return;
      }
      setBusyId(item.id);
      setError(null);
      try {
        const res = await apiFetch(`/api/care/${item.id}/dismiss`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        });
        if (!res.ok) throw new Error("Failed to dismiss task");
        setDismissingId(null);
        setDismissReason("");
        removeItem(item.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to dismiss task");
      } finally {
        setBusyId(null);
      }
    },
    [dismissReason, removeItem],
  );

  const openReschedule = useCallback((item: OverdueCareItem) => {
    setReschedulingId(item.id);
    setRescheduleDate("");
    setDismissingId(null);
  }, []);

  const submitReschedule = useCallback(
    async (item: OverdueCareItem) => {
      if (!rescheduleDate) {
        setError("Please choose a new date to reschedule.");
        return;
      }
      setBusyId(item.id);
      setError(null);
      try {
        const res = await apiFetch(`/api/care/${item.id}/reschedule`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dueDate: rescheduleDate }),
        });
        if (!res.ok) throw new Error("Failed to reschedule task");
        setReschedulingId(null);
        setRescheduleDate("");
        removeItem(item.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to reschedule task");
      } finally {
        setBusyId(null);
      }
    },
    [rescheduleDate, removeItem],
  );

  const sortedItems = useMemo(
    () =>
      [...items].sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      ),
    [items],
  );

  return (
    <section className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Overdue Care Triage</h2>
          <p className="text-sm text-gray-500">
            Review overdue care tasks across all pets and dismiss, reschedule, or record them as done.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          Back to dashboard
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">Loading overdue care tasks…</p>
      ) : sortedItems.length === 0 ? (
        <p className="text-sm text-gray-500">No overdue care tasks. Everything is up to date.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {sortedItems.map((item) => {
            const isBusy = busyId === item.id;
            const isDismissing = dismissingId === item.id;
            const isRescheduling = reschedulingId === item.id;
            return (
              <li key={item.id} className="py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-gray-900">{item.title}</p>
                    <p className="text-sm text-gray-500">
                      {item.petName} · Due {formatDueDate(item.dueDate)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRecordDone(item)}
                      className="rounded-md bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      Record as Done
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openReschedule(item)}
                      className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openDismiss(item)}
                      className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>

                {isDismissing && (
                  <div className="mt-3 rounded-md border border-gray-200 bg-gray-50 p-3">
                    <label
                      htmlFor={`dismiss-reason-${item.id}`}
                      className="block text-sm font-medium text-gray-700"
                    >
                      Reason for dismissal (required)
                    </label>
                    <textarea
                      id={`dismiss-reason-${item.id}`}
                      value={dismissReason}
                      onChange={(e) => setDismissReason(e.target.value)}
                      rows={2}
                      required
                      className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                      placeholder="e.g. Pet is no longer in the household"
                    />
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy || !dismissReason.trim()}
                        onClick={() => submitDismiss(item)}
                        className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Confirm Dismiss
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setDismissingId(null);
                          setDismissReason("");
                        }}
                        className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {isRescheduling && (
                  <div className="mt-3 rounded-md border border-gray-200 bg-gray-50 p-3">
                    <label
                      htmlFor={`reschedule-date-${item.id}`}
                      className="block text-sm font-medium text-gray-700"
                    >
                      New due date
                    </label>
                    <input
                      id={`reschedule-date-${item.id}`}
                      type="date"
                      value={rescheduleDate}
                      onChange={(e) => setRescheduleDate(e.target.value)}
                      className="mt-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={isBusy || !rescheduleDate}
                        onClick={() => submitReschedule(item)}
                        className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        Confirm Reschedule
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setReschedulingId(null);
                          setRescheduleDate("");
                        }}
                        className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
