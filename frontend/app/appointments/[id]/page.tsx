'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';

interface ChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

interface Appointment {
  id: string;
  petId?: string;
  petName?: string;
  vetName?: string;
  date?: string;
  reason?: string;
  checklist?: ChecklistItem[];
}

const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

export default function AppointmentDetailPage() {
  const params = useParams<{ id: string }>();
  const appointmentId = params?.id;

  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [newItemText, setNewItemText] = useState('');
  const [saving, setSaving] = useState(false);
  const [reminderSent, setReminderSent] = useState(false);

  const loadAppointment = useCallback(async () => {
    if (!appointmentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/appointments/${appointmentId}`);
      if (!res.ok) throw new Error('Failed to load appointment');
      const data: Appointment = await res.json();
      setAppointment(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load appointment');
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    loadAppointment();
  }, [loadAppointment]);

  const checklist = appointment?.checklist ?? [];
  const uncheckedItems = useMemo(
    () => checklist.filter((item) => !item.checked),
    [checklist]
  );
  const completedCount = checklist.length - uncheckedItems.length;

  const persistChecklist = useCallback(
    async (nextChecklist: ChecklistItem[]) => {
      if (!appointmentId) return;
      setSaving(true);
      try {
        const res = await fetch(`/api/appointments/${appointmentId}/checklist`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ checklist: nextChecklist }),
        });
        if (!res.ok) throw new Error('Failed to save checklist');
        setAppointment((prev) =>
          prev ? { ...prev, checklist: nextChecklist } : prev
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to save checklist');
      } finally {
        setSaving(false);
      }
    },
    [appointmentId]
  );

  const handleAddItem = async () => {
    const text = newItemText.trim();
    if (!text) return;
    const nextChecklist: ChecklistItem[] = [
      ...checklist,
      { id: crypto.randomUUID(), text, checked: false },
    ];
    setNewItemText('');
    await persistChecklist(nextChecklist);
  };

  const handleToggleItem = async (id: string) => {
    const nextChecklist = checklist.map((item) =>
      item.id === id ? { ...item, checked: !item.checked } : item
    );
    await persistChecklist(nextChecklist);
  };

  const handleRemoveItem = async (id: string) => {
    const nextChecklist = checklist.filter((item) => item.id !== id);
    await persistChecklist(nextChecklist);
  };

  useEffect(() => {
    if (!appointment?.date || reminderSent) return;
    const appointmentTime = new Date(appointment.date).getTime();
    if (Number.isNaN(appointmentTime)) return;
    const msUntil = appointmentTime - Date.now();
    if (msUntil <= 0 || msUntil > REMINDER_WINDOW_MS) return;
    if (uncheckedItems.length === 0) return;

    const sendReminder = async () => {
      try {
        await fetch(`/api/appointments/${appointmentId}/reminder`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            appointmentId,
            uncheckedItems: uncheckedItems.map((item) => item.text),
          }),
        });
        setReminderSent(true);
      } catch {
        // Reminder delivery is best-effort; the checklist remains available.
      }
    };

    sendReminder();
  }, [appointment?.date, appointmentId, reminderSent, uncheckedItems]);

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="text-gray-500">Loading appointment…</p>
      </main>
    );
  }

  if (error && !appointment) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="text-red-600">{error}</p>
      </main>
    );
  }

  if (!appointment) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="text-gray-500">Appointment not found.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">Appointment Details</h1>
        <p className="mt-1 text-sm text-gray-600">
          {appointment.petName ? `Pet: ${appointment.petName}` : null}
          {appointment.vetName ? ` · Vet: ${appointment.vetName}` : null}
        </p>
        {appointment.date ? (
          <p className="text-sm text-gray-600">
            {new Date(appointment.date).toLocaleString()}
          </p>
        ) : null}
        {appointment.reason ? (
          <p className="mt-2 text-sm text-gray-700">{appointment.reason}</p>
        ) : null}
      </header>

      <section className="rounded-lg border border-gray-200 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-medium">Preparation Checklist</h2>
          <span className="text-sm text-gray-600">
            {completedCount}/{checklist.length} completed
          </span>
        </div>

        {checklist.length === 0 ? (
          <p className="mb-3 text-sm text-gray-500">
            No preparation items yet. Add items such as fasting, bringing
            documents, or listing symptoms.
          </p>
        ) : (
          <ul className="mb-4 space-y-2">
            {checklist.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded border border-gray-100 px-3 py-2"
              >
                <label className="flex flex-1 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => handleToggleItem(item.id)}
                    disabled={saving}
                    className="h-4 w-4"
                  />
                  <span
                    className={
                      item.checked ? 'text-gray-400 line-through' : 'text-gray-800'
                    }
                  >
                    {item.text}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => handleRemoveItem(item.id)}
                  disabled={saving}
                  className="text-sm text-red-600 hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddItem();
              }
            }}
            placeholder="Add a preparation item…"
            className="flex-1 rounded border border-gray-300 px-3 py-2 text-sm"
            disabled={saving}
          />
          <button
            type="button"
            onClick={handleAddItem}
            disabled={saving || !newItemText.trim()}
            className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Add
          </button>
        </div>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      </section>
    </main>
  );
}
