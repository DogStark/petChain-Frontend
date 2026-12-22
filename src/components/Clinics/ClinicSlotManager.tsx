import axios from 'axios';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
  clinicSlotsAPI,
  type ClinicAppointmentType,
  type SlotBlock,
  type SlotBlockReason,
  type SlotWindow,
  type VetOccupancy,
  type VetSlotTemplate,
} from '@/lib/api/clinicSlotsAPI';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TYPE_LABELS: Record<ClinicAppointmentType, string> = {
  CHECKUP: 'Check-up',
  VACCINATION: 'Vaccination',
  GROOMING: 'Grooming',
  EMERGENCY: 'Emergency',
  SURGERY_CONSULT: 'Surgery consult',
  OTHER: 'Other',
};

function mondayOf(date: Date): string {
  const d = new Date(date);
  const diff = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function message(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const m = (err.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof m === 'string') return m;
    if (Array.isArray(m) && typeof m[0] === 'string') return m[0];
  }
  return fallback;
}

/**
 * Clinic admin panel for appointment slots (#1655): weekly templates per vet,
 * blocked periods, slot length per appointment type, and a weekly occupancy
 * overview. Changes apply to the booking calendar immediately.
 */
export default function ClinicSlotManager({ clinicId }: { clinicId: string }) {
  const [templates, setTemplates] = useState<VetSlotTemplate[]>([]);
  const [blocks, setBlocks] = useState<SlotBlock[]>([]);
  const [durations, setDurations] = useState<Record<ClinicAppointmentType, number> | null>(null);
  const [occupancy, setOccupancy] = useState<VetOccupancy[]>([]);
  const [weekStart, setWeekStart] = useState(mondayOf(new Date()));
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // template editor
  const [vetId, setVetId] = useState('');
  const [vetName, setVetName] = useState('');
  const [windows, setWindows] = useState<SlotWindow[]>([{ dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }]);

  // block form
  const [block, setBlock] = useState<{ vetId: string; startsAt: string; endsAt: string; reason: SlotBlockReason; note: string }>({
    vetId: '',
    startsAt: '',
    endsAt: '',
    reason: 'holiday',
    note: '',
  });

  const vets = useMemo(() => {
    const map = new Map<string, string>();
    templates.forEach((t) => map.set(t.vetId, t.vetName));
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [templates]);

  const load = useCallback(async () => {
    try {
      const [t, b, d, o] = await Promise.all([
        clinicSlotsAPI.templates(clinicId),
        clinicSlotsAPI.blocks(clinicId),
        clinicSlotsAPI.durations(clinicId),
        clinicSlotsAPI.occupancy(clinicId, weekStart),
      ]);
      setTemplates(t);
      setBlocks(b);
      setDurations(d);
      setOccupancy(o);
    } catch (err) {
      setError(message(err, 'Could not load slot settings.'));
    }
  }, [clinicId, weekStart]);

  useEffect(() => {
    load();
  }, [load]);

  const editVet = (id: string) => {
    const rows = templates.filter((t) => t.vetId === id);
    setVetId(id);
    setVetName(rows[0]?.vetName ?? '');
    setWindows(rows.map(({ dayOfWeek, startTime, endTime }) => ({ dayOfWeek, startTime, endTime })));
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      await clinicSlotsAPI.setTemplate(clinicId, vetId.trim(), vetName.trim(), windows);
      setStatus(`Weekly slots saved for ${vetName.trim()}.`);
      await load();
    } catch (err) {
      setError(message(err, 'Could not save the weekly template.'));
    }
  };

  const addBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      await clinicSlotsAPI.createBlock(clinicId, {
        vetId: block.vetId || undefined,
        startsAt: new Date(block.startsAt).toISOString(),
        endsAt: new Date(block.endsAt).toISOString(),
        reason: block.reason,
        note: block.note.trim() || undefined,
      });
      setStatus('Slots blocked.');
      setBlock({ vetId: '', startsAt: '', endsAt: '', reason: 'holiday', note: '' });
      await load();
    } catch (err) {
      setError(message(err, 'Could not block those slots.'));
    }
  };

  const removeBlock = async (id: string) => {
    try {
      await clinicSlotsAPI.removeBlock(clinicId, id);
      await load();
    } catch (err) {
      setError(message(err, 'Could not remove the block.'));
    }
  };

  const saveDurations = async () => {
    if (!durations) return;
    setError(null);
    try {
      const saved = await clinicSlotsAPI.setDurations(
        clinicId,
        (Object.keys(durations) as ClinicAppointmentType[]).map((appointmentType) => ({
          appointmentType,
          durationMinutes: durations[appointmentType],
        })),
      );
      setDurations(saved);
      setStatus('Slot durations saved.');
      await load();
    } catch (err) {
      setError(message(err, 'Could not save durations.'));
    }
  };

  const vetLabel = (id: string | null) => (id ? vets.find((v) => v.id === id)?.name ?? 'Vet' : 'Whole clinic');

  return (
    <div className="space-y-8 text-sm">
      {status && <p role="status" className="rounded bg-green-50 p-2 text-green-800">{status}</p>}
      {error && <p role="alert" className="rounded bg-red-50 p-2 text-red-700">{error}</p>}

      <section aria-labelledby="occupancy-heading">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 id="occupancy-heading" className="text-lg font-semibold">Weekly occupancy</h2>
          <label className="flex items-center gap-2">
            Week of
            <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="rounded border px-2 py-1" />
          </label>
        </div>
        {occupancy.length === 0 ? (
          <p className="text-gray-500">No vet schedules yet.</p>
        ) : (
          <table className="w-full text-left" aria-label="Weekly occupancy">
            <thead>
              <tr className="border-b text-xs text-gray-500">
                <th className="py-1">Vet</th>
                {occupancy[0].days.map((d) => (
                  <th key={d.date} className="py-1">{DAYS[new Date(`${d.date}T00:00:00`).getDay()]}</th>
                ))}
                <th className="py-1">Week</th>
              </tr>
            </thead>
            <tbody>
              {occupancy.map((v) => (
                <tr key={v.vetId} className="border-b">
                  <td className="py-1 font-medium">{v.vetName}</td>
                  {v.days.map((d) => (
                    <td key={d.date} className="py-1" title={`${d.bookedMinutes}/${d.availableMinutes} min booked`}>
                      {d.availableMinutes ? `${d.occupancy}%` : '—'}
                    </td>
                  ))}
                  <td className="py-1 font-semibold">{v.occupancy}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section aria-labelledby="templates-heading" className="rounded-lg border p-4">
        <h2 id="templates-heading" className="mb-2 text-lg font-semibold">Weekly slot templates</h2>
        {vets.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {vets.map((v) => (
              <button key={v.id} type="button" onClick={() => editVet(v.id)} className="rounded border px-2 py-1">
                Edit {v.name}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={saveTemplate} aria-label="Weekly slot template" className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input aria-label="Vet ID" placeholder="Vet ID" value={vetId} onChange={(e) => setVetId(e.target.value)} className="flex-1 rounded border px-2 py-1 font-mono text-xs" required />
            <input aria-label="Vet name" placeholder="Vet name" value={vetName} onChange={(e) => setVetName(e.target.value)} className="flex-1 rounded border px-2 py-1" required />
          </div>
          {windows.map((w, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select aria-label={`Window ${i + 1} day`} value={w.dayOfWeek} onChange={(e) => setWindows((rows) => rows.map((r, j) => (j === i ? { ...r, dayOfWeek: Number(e.target.value) } : r)))} className="rounded border px-2 py-1">
                {DAYS.map((d, n) => (
                  <option key={d} value={n}>{d}</option>
                ))}
              </select>
              <input aria-label={`Window ${i + 1} start`} type="time" value={w.startTime} onChange={(e) => setWindows((rows) => rows.map((r, j) => (j === i ? { ...r, startTime: e.target.value } : r)))} className="rounded border px-2 py-1" />
              <span>to</span>
              <input aria-label={`Window ${i + 1} end`} type="time" value={w.endTime} onChange={(e) => setWindows((rows) => rows.map((r, j) => (j === i ? { ...r, endTime: e.target.value } : r)))} className="rounded border px-2 py-1" />
              <button type="button" onClick={() => setWindows((rows) => rows.filter((_, j) => j !== i))} className="text-xs text-red-700">Remove</button>
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={() => setWindows((rows) => [...rows, { dayOfWeek: 1, startTime: '09:00', endTime: '17:00' }])} className="rounded border px-2 py-1">Add window</button>
            <button type="submit" className="rounded bg-blue-600 px-3 py-1 font-semibold text-white">Save template</button>
          </div>
        </form>
      </section>

      <section aria-labelledby="blocks-heading" className="rounded-lg border p-4">
        <h2 id="blocks-heading" className="mb-2 text-lg font-semibold">Blocked slots</h2>
        <form onSubmit={addBlock} aria-label="Block slots" className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col">
            <span>Vet</span>
            <select value={block.vetId} onChange={(e) => setBlock({ ...block, vetId: e.target.value })} className="rounded border px-2 py-1">
              <option value="">Whole clinic</option>
              {vets.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col">
            <span>From</span>
            <input type="datetime-local" required value={block.startsAt} onChange={(e) => setBlock({ ...block, startsAt: e.target.value })} className="rounded border px-2 py-1" />
          </label>
          <label className="flex flex-col">
            <span>To</span>
            <input type="datetime-local" required value={block.endsAt} onChange={(e) => setBlock({ ...block, endsAt: e.target.value })} className="rounded border px-2 py-1" />
          </label>
          <label className="flex flex-col">
            <span>Reason</span>
            <select value={block.reason} onChange={(e) => setBlock({ ...block, reason: e.target.value as SlotBlockReason })} className="rounded border px-2 py-1">
              <option value="holiday">Holiday</option>
              <option value="training">Training</option>
              <option value="surgery">Surgery</option>
              <option value="other">Other</option>
            </select>
          </label>
          <button type="submit" className="rounded bg-blue-600 px-3 py-1 font-semibold text-white">Block</button>
        </form>
        <ul className="mt-3 divide-y" aria-label="Blocked periods">
          {blocks.map((b) => (
            <li key={b.id} className="flex items-center justify-between py-1">
              <span>
                {vetLabel(b.vetId)} · {new Date(b.startsAt).toLocaleString()} – {new Date(b.endsAt).toLocaleString()} · {b.reason}
              </span>
              <button type="button" onClick={() => removeBlock(b.id)} className="text-xs text-red-700">Unblock</button>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="durations-heading" className="rounded-lg border p-4">
        <h2 id="durations-heading" className="mb-2 text-lg font-semibold">Slot duration by appointment type</h2>
        {durations && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(durations) as ClinicAppointmentType[]).map((type) => (
              <label key={type} className="flex items-center justify-between gap-2">
                <span>{TYPE_LABELS[type] ?? type}</span>
                <input
                  aria-label={`${TYPE_LABELS[type] ?? type} minutes`}
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={durations[type]}
                  onChange={(e) => setDurations({ ...durations, [type]: Number(e.target.value) })}
                  className="w-20 rounded border px-2 py-1"
                />
              </label>
            ))}
          </div>
        )}
        <button type="button" onClick={saveDurations} className="mt-3 rounded bg-blue-600 px-3 py-1 font-semibold text-white">Save durations</button>
      </section>
    </div>
  );
}
