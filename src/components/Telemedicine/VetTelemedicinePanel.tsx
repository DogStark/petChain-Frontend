import axios from 'axios';
import React, { useCallback, useEffect, useState } from 'react';

import {
  telemedicineAPI,
  type TelemedicineWindow,
  type VideoConsultation,
} from '@/lib/api/telemedicineAPI';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function errorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = (err.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') return message;
  }
  return fallback;
}

/**
 * Vet-facing telemedicine panel (#1646): opt in to video consultations, set
 * weekly video slots (separate from in-clinic hours), and add post-call notes
 * that are saved to the pet's medical record.
 */
export default function VetTelemedicinePanel() {
  const [offers, setOffers] = useState(false);
  const [windows, setWindows] = useState<TelemedicineWindow[]>([]);
  const [consultations, setConsultations] = useState<VideoConsultation[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notesFor, setNotesFor] = useState<string | null>(null);
  const [notes, setNotes] = useState({ diagnosis: '', treatment: '', notes: '' });

  const load = useCallback(async () => {
    try {
      const mine = await telemedicineAPI.getMyAvailability();
      setOffers(mine.offersTelemedicine);
      setWindows(mine.slots.map(({ dayOfWeek, startTime, endTime, slotMinutes }) => ({ dayOfWeek, startTime, endTime, slotMinutes })));
      setConsultations(await telemedicineAPI.listMine());
    } catch (err) {
      setError(errorMessage(err, 'Could not load your telemedicine settings.'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    setError(null);
    setStatus(null);
    try {
      const saved = await telemedicineAPI.setMyAvailability({ offersTelemedicine: offers, slots: windows });
      setOffers(saved.offersTelemedicine);
      setStatus('Telemedicine availability saved.');
    } catch (err) {
      setError(errorMessage(err, 'Could not save availability.'));
    }
  };

  const submitNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notesFor) return;
    setError(null);
    try {
      await telemedicineAPI.addNotes(notesFor, {
        diagnosis: notes.diagnosis.trim(),
        treatment: notes.treatment.trim(),
        notes: notes.notes.trim() || undefined,
      });
      setStatus("Notes saved to the pet's medical record.");
      setNotesFor(null);
      setNotes({ diagnosis: '', treatment: '', notes: '' });
      setConsultations(await telemedicineAPI.listMine());
    } catch (err) {
      setError(errorMessage(err, 'Could not save consultation notes.'));
    }
  };

  const updateWindow = (i: number, patch: Partial<TelemedicineWindow>) =>
    setWindows((rows) => rows.map((row, j) => (j === i ? { ...row, ...patch } : row)));

  return (
    <div className="space-y-6">
      <section aria-labelledby="tm-availability" className="rounded-lg border p-4">
        <h2 id="tm-availability" className="text-lg font-semibold">Video consultation availability</h2>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} />
          I am available for video consultations
        </label>
        <p className="mt-2 text-xs text-gray-500">Weekly video slots (UTC). These are separate from your clinic&apos;s in-person hours.</p>
        <ul className="mt-2 space-y-2" aria-label="Video slots">
          {windows.map((w, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
              <select aria-label={`Slot ${i + 1} day`} value={w.dayOfWeek} onChange={(e) => updateWindow(i, { dayOfWeek: Number(e.target.value) })} className="rounded border px-2 py-1">
                {DAYS.map((d, n) => (
                  <option key={d} value={n}>
                    {d}
                  </option>
                ))}
              </select>
              <input aria-label={`Slot ${i + 1} start`} type="time" value={w.startTime} onChange={(e) => updateWindow(i, { startTime: e.target.value })} className="rounded border px-2 py-1" />
              <span>to</span>
              <input aria-label={`Slot ${i + 1} end`} type="time" value={w.endTime} onChange={(e) => updateWindow(i, { endTime: e.target.value })} className="rounded border px-2 py-1" />
              <button type="button" onClick={() => setWindows((rows) => rows.filter((_, j) => j !== i))} className="text-xs text-red-700">
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => setWindows((rows) => [...rows, { dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotMinutes: 30 }])} className="rounded border px-3 py-1 text-sm">
            Add video slot
          </button>
          <button type="button" onClick={save} className="rounded bg-blue-600 px-3 py-1 text-sm font-semibold text-white">
            Save availability
          </button>
        </div>
      </section>

      {status && <p role="status" className="text-sm text-green-700">{status}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <section aria-labelledby="tm-consultations" className="rounded-lg border p-4">
        <h2 id="tm-consultations" className="text-lg font-semibold">Video consultations</h2>
        {consultations.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">No video consultations yet.</p>
        ) : (
          <ul className="mt-2 divide-y text-sm">
            {consultations.map((c) => (
              <li key={c.id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {new Date(c.scheduledAt).toLocaleString()} · {c.status}
                    {c.reason ? ` · ${c.reason}` : ''}
                  </span>
                  <span className="flex gap-2">
                    <a href={c.videoUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">
                      Join call
                    </a>
                    {c.status === 'scheduled' && !c.medicalRecordId && (
                      <button type="button" onClick={() => setNotesFor(c.id)} className="rounded border px-2 py-0.5 text-xs">
                        Add notes
                      </button>
                    )}
                  </span>
                </div>
                {notesFor === c.id && (
                  <form onSubmit={submitNotes} aria-label="Consultation notes" className="mt-2 space-y-2">
                    <input aria-label="Diagnosis" placeholder="Diagnosis" required value={notes.diagnosis} onChange={(e) => setNotes({ ...notes, diagnosis: e.target.value })} className="w-full rounded border px-2 py-1" />
                    <input aria-label="Treatment" placeholder="Treatment" required value={notes.treatment} onChange={(e) => setNotes({ ...notes, treatment: e.target.value })} className="w-full rounded border px-2 py-1" />
                    <textarea aria-label="Notes" placeholder="Notes" value={notes.notes} onChange={(e) => setNotes({ ...notes, notes: e.target.value })} className="w-full rounded border px-2 py-1" />
                    <button type="submit" className="rounded bg-blue-600 px-3 py-1 text-xs font-semibold text-white">
                      Save to medical record
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
