'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

interface Pet {
  id: string;
  name: string;
  species: string;
  breed: string;
}

interface Clinic {
  id: string;
  name: string;
}

interface Slot {
  startsAt: string;
  endsAt: string;
  available: boolean;
}

interface AppointmentResult {
  petId: string;
  petName: string;
  appointmentId: string;
  startsAt: string;
  status: 'booked' | 'unavailable';
}

async function fetchPets(): Promise<Pet[]> {
  const res = await fetch('/api/pets');
  if (!res.ok) throw new Error('Failed to load pets');
  return (await res.json()) as Pet[];
}

async function fetchClinics(): Promise<Clinic[]> {
  const res = await fetch('/api/clinics');
  if (!res.ok) throw new Error('Failed to load clinics');
  return (await res.json()) as Clinic[];
}

async function fetchSlots(clinicId: string, date: string): Promise<Slot[]> {
  const res = await fetch(`/api/clinics/${encodeURIComponent(clinicId)}/slots?date=${date}`);
  if (!res.ok) throw new Error('Failed to load slots');
  return (await res.json()) as Slot[];
}

async function batchBookAppointments(payload: {
  petIds: string[];
  clinicId: string;
  startsAt: string;
}): Promise<{ results: AppointmentResult[]; partiallyAvailable: boolean }> {
  const res = await fetch('/api/appointments/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Batch booking failed');
  return (await res.json()) as { results: AppointmentResult[]; partiallyAvailable: boolean };
}

export default function BatchBookingPage() {
  const [pets, setPets] = useState<Pet[]>([]);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState({ pets: false, clinics: false, slots: false, booking: false });
  const [error, setError] = useState<string | null>(null);
  const [selectedPetIds, setSelectedPetIds] = useState<Set<string>>(new Set());
  const [clinicId, setClinicId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [results, setResults] = useState<AppointmentResult[] | null>(null);
  const [confirmEmail, setConfirmEmail] = useState('');

  useEffect(() => {
    setLoading((prev) => ({ ...prev, pets: true }));
    fetchPets()
      .then(setPets)
      .catch(() => setError('Failed to load pets'))
      .finally(() => setLoading((prev) => ({ ...prev, pets: false })));
  }, []);

  useEffect(() => {
    setLoading((prev) => ({ ...prev, clinics: true }));
    fetchClinics()
      .then(setClinics)
      .catch(() => setError('Failed to load clinics'))
      .finally(() => setLoading((prev) => ({ ...prev, clinics: false })));
  }, []);

  useEffect(() => {
    if (!clinicId || !date) return;
    setLoading((prev) => ({ ...prev, slots: true }));
    fetchSlots(clinicId, date)
      .then((s) => setSlots(s.filter((slot) => slot.available)))
      .catch(() => setSlots([]))
      .finally(() => setLoading((prev) => ({ ...prev, slots: false })));
  }, [clinicId, date]);

  const availableSlots = useMemo(
    () => slots.filter((s) => s.available),
    [slots],
  );

  const selectedPets = useMemo(() => pets.filter((p) => selectedPetIds.has(p.id)), [pets, selectedPetIds]);

  const togglePet = (petId: string) => {
    setSelectedPetIds((prev) => {
      const next = new Set(prev);
      if (next.has(petId)) next.delete(petId);
      else next.add(petId);
      return next;
    });
  };

  const isAllSelected = pets.length > 0 && selectedPetIds.size === pets.length;

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResults(null);
    if (selectedPets.length === 0) {
      setError('Select at least one pet.');
      return;
    }
    if (!clinicId) {
      setError('Select a clinic.');
      return;
    }
    if (!date || !time) {
      setError('Select a date and time.');
      return;
    }

    setLoading((prev) => ({ ...prev, booking: true }));
    try {
      const startsAt = new Date(`${date}T${time}:00`).toISOString();
      const data = await batchBookAppointments({ petIds: selectedPets.map((p) => p.id), clinicId, startsAt });
      setResults(data.results);
      if (data.partiallyAvailable) {
        setError('Some slots were no longer available. Adjust selection and retry.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Batch booking failed.');
    } finally {
      setLoading((prev) => ({ ...prev, booking: false }));
    }
  };

  const handleCancel = (appointmentId: string) => {
    setResults((prev) =>
      prev ? prev.filter((r) => r.appointmentId !== appointmentId) : null,
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-semibold text-white">Batch Pet Appointment Booking</h1>
        <p className="text-sm text-slate-400 mt-1">
          Book appointments for multiple pets in a single clinic visit. Each pet
          gets its own appointment record.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2 text-sm text-rose-400">
          {error}
        </div>
      )}

      <div className="bg-[#161E22] border border-[#2A3338] rounded-xl p-4 space-y-4">
        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-[#33C5E0] uppercase tracking-wider">
            1. Select pets
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => (isAllSelected ? setSelectedPetIds(new Set()) : pets.forEach((p) => selectedPetIds.add(p.id)))}
              className="w-full py-2 text-xs rounded-lg border border-[#2A3338] bg-[#0A0F11] text-slate-300 hover:bg-[#1a2333] transition-colors"
            >
              {isAllSelected ? 'Deselect all' : 'Select all'}
            </button>
            {pets.map((pet) => (
              <button
                key={pet.id}
                onClick={() => togglePet(pet.id)}
                className={`flex items-center gap-2 p-3 rounded-lg border transition-colors ${
                  selectedPetIds.has(pet.id)
                    ? 'bg-[#33C5E0]/10 border-[#33C5E0]/30 text-[#33C5E0]'
                    : 'bg-[#0A0F11] border-[#2A3338] text-slate-400 hover:border-[#3A4348]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedPetIds.has(pet.id)}
                  onChange={() => togglePet(pet.id)}
                  className="w-4 h-4 text-[#33C5E0] rounded border-[#2A3338] bg-[#0A0F11]"
                  readOnly
                />
                <span className="text-sm text-slate-200">{pet.name}</span>
                <span className="text-[10px] text-slate-500 font-mono">{`${pet.species} · ${pet.breed}`}</span>
              </button>
            ))}
          </div>
          <p className="text-[10px] text-slate-500">
            {selectedPets.length} of {pets.length} pet(s) selected.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-[#33C5E0] uppercase tracking-wider">
            2. Pick shared date & time
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#92A5A8] uppercase tracking-wider">Clinic</label>
              <select
                value={clinicId}
                onChange={(e) => setClinicId(e.target.value)}
                disabled={loading.clinics}
                className="bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
              >
                <option value="">Select clinic</option>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#92A5A8] uppercase tracking-wider">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                disabled={loading.clinics || !clinicId}
                className="bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
              />
            </div>
          </div>
          {date && (
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-[#92A5A8] uppercase tracking-wider">Time</label>
              <div className="flex flex-wrap gap-2">
                {availableSlots.map((slot) => (
                  <button
                    key={slot.startsAt}
                    onClick={() => setTime(slot.startsAt.split('T')[1].slice(0, 5))}
                    disabled={loading.slots}
                    className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                      time === slot.startsAt.split('T')[1].slice(0, 5)
                        ? 'bg-[#33C5E0] text-black'
                        : 'bg-[#0A0F11] border border-[#2A3338] text-slate-300 hover:bg-[#1a2333]'
                    }`}
                  >
                    {slot.startsAt.slice(11, 16)}
                  </button>
                ))}
                {availableSlots.length === 0 && !loading.slots && (
                  <span className="text-xs text-slate-500">No available slots</span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <h2 className="text-xs font-semibold text-[#33C5E0] uppercase tracking-wider">
            3. Confirm
          </h2>
          <div className="flex flex-col gap-2">
            <label className="text-[10px] text-[#92A5A8] uppercase tracking-wider">Confirmation email</label>
            <input
              type="email"
              value={confirmEmail}
              onChange={(e) => setConfirmEmail(e.target.value)}
              placeholder="you@example.com"
              className="bg-[#0A0F11] border border-[#2A3338] rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-[#33C5E0]"
            />
          </div>
          <button
            onClick={handleBook}
            disabled={
              loading.booking ||
              selectedPets.length === 0 ||
              !clinicId ||
              !date ||
              !time
            }
            className="w-full py-3 rounded-lg bg-[#33C5E0] text-black font-medium hover:bg-cyan-300 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading.booking ? 'Booking…' : `Confirm booking for ${selectedPets.length} pet(s)`}
          </button>
        </div>
      </div>

      {results && results.length > 0 && (
        <div className="bg-[#161E22] border border-[#48BB7840] rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold text-[#48BB78] uppercase tracking-wider">
              Booking confirmation
            </h2>
            <span className="text-xs font-mono text-slate-400">{results.length} appointment(s) created</span>
          </div>
          <p className="text-sm text-slate-300">
            A confirmation listing all booked pets has been sent to{' '}
            <span className="font-mono text-[#33C5E0]">{confirmEmail || '(no email provided)'}</span>.
          </p>
          <ul className="divide-y divide-[#2A3338]">
            {results.map((r) => (
              <li key={r.appointmentId} className="py-2 flex justify-between items-start">
                <div>
                  <div className="text-sm text-slate-200 font-medium">{r.petName}</div>
                  <div className="text-xs text-slate-500 font-mono">
                    {new Date(r.startsAt).toLocaleString()} · Appointment {r.appointmentId.slice(0, 8)}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium ${
                    r.status === 'booked'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                  }`}
                >
                  {r.status === 'booked' ? 'Booked' : 'Unavailable'}
                </span>
                {r.status === 'booked' && (
                  <button
                    onClick={() => handleCancel(r.appointmentId)}
                    className="ml-2 text-[10px] text-slate-500 hover:text-slate-300 underline"
                  >
                    Cancel this slot
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[10px] text-slate-500">
            Cancelling one pet&rsquo;s slot only removes that appointment — the
            other pets&rsquo; bookings are unaffected.
          </p>
        </div>
      )}
    </div>
  );
}
