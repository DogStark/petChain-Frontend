"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

type OverdueItem = {
  id: string;
  petId: string;
  petName: string;
  title: string;
  dueDate: string;
  kind: string;
};

type TriageAction = "dismiss" | "reschedule" | "done";

export default function NotificationsPage() {
  const [items, setItems] = useState<OverdueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [action, setAction] = useState<TriageAction | null>(null);
  const [reason, setReason] = useState("");
  const [newDate, setNewDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/care/overdue");
      if (!res.ok) throw new Error("Failed to load overdue care tasks");
      const data = await res.json();
      setItems(Array.isArray(data) ? data : data.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overdue care tasks");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeItem = useMemo(
    () => items.find((item) => item.id === activeId) ?? null,
    [items, activeId]
  );

  const openAction = (id: string, next: TriageAction) => {
    setActiveId(id);
    setAction(next);
    setReason("");
    setNewDate("");
  };

  const closeAction = () => {
    setActiveId(null);
    setAction(null);
    setReason("");
    setNewDate("");
  };

  const canSubmit = () => {
    if (!activeItem || !action) return false;
    if (action === "dismiss") return reason.trim().length > 0;
    if (action === "reschedule") return newDate.length > 0;
    return true;
  };

  const submitAction = async () => {
    if (!activeItem || !action || !canSubmit()) return;
    setSubmitting(true);
    setError(null);
    try {
      const body: Record<string, string> = { action };
      if (action === "dismiss") body.reason = reason.trim();
      if (action === "reschedule") body.dueDate = newDate;
      const res = await apiFetch(`/api/care/overdue/${activeItem.id}/triage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to update overdue care task");
      setItems((prev) => prev.filter((item) => item.id !== activeItem.id));
      closeAction();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update overdue care task");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Alert Triage</h1>
          <p className="text-sm text-gray-600">
            Review overdue care tasks across all pets.
          </p>
        </div>
        <Link href="/dashboard" className="text-sm text-blue-600 hover:underline">
          Back to dashboard
        </Link>
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-600">Loading overdue care tasks…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-600">No overdue care tasks. Nice work!</p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.id}
              className="rounded border border-gray-200 p-4 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{item.title}</p>
                  <p className="text-sm text-gray-600">
                    {item.petName} · Due {new Date(item.dueDate).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openAction(item.id, "dismiss")}
                    className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => openAction(item.id, "reschedule")}
                    className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
                  >
                    Reschedule
                  </button>
                  <button
                    type="button"
                    onClick={() => openAction(item.id, "done")}
                    className="rounded bg-blue-600 px-3 py-1 text-sm text-white hover:bg-blue-700"
                  >
                    Record as Done
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {activeItem && action && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded bg-white p-6 shadow-lg">
            <h2 className="mb-2 text-lg font-semibold">
              {action === "dismiss"
                ? "Dismiss overdue task"
                : action === "reschedule"
                ? "Reschedule overdue task"
                : "Record as done"}
            </h2>
            <p className="mb-4 text-sm text-gray-600">
              {activeItem.title} · {activeItem.petName}
            </p>

            {action === "dismiss" && (
              <label className="mb-4 block text-sm">
                <span className="mb-1 block font-medium">Reason (required)</span>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  className="w-full rounded border border-gray-300 p-2"
                  placeholder="Why is this being dismissed?"
                />
              </label>
            )}

            {action === "reschedule" && (
              <label className="mb-4 block text-sm">
                <span className="mb-1 block font-medium">New due date</span>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full rounded border border-gray-300 p-2"
                />
              </label>
            )}

            {action === "done" && (
              <p className="mb-4 text-sm text-gray-600">
                Mark this care task as completed today?
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={closeAction}
                className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
                disabled={submitting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitAction}
                disabled={!canSubmit() || submitting}
                className="rounded bg-blue-600 px-3 py-1 text-sm text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? "Saving…" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
