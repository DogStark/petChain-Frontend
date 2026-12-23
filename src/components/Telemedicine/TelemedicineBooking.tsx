import axios from 'axios';
import { Video } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { petAPI } from '@/lib/api/petAPI';
import {
  telemedicineAPI,
  type TelemedicineSlot,
  type TelemedicineVet,
  type VideoConsultation,
} from '@/lib/api/telemedicineAPI';

interface Props {
  onBooked?: (consultation: VideoConsultation) => void;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function errorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = (err.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') return message;
  }
  return fallback;
}

/**
 * Video-only appointment booking (#1646): pick a pet, a vet who offers video
 * consultations, and one of their telemedicine slots (separate from in-clinic
 * hours). The video link is emailed to both parties and shown on success.
 */
export default function TelemedicineBooking({ onBooked }: Props) {
  const [pets, setPets] = useState<{ id: string; name: string }[]>([]);
  const [vets, setVets] = useState<TelemedicineVet[]>([]);
  const [petId, setPetId] = useState('');
  const [vetId, setVetId] = useState('');
  const [date, setDate] = useState(todayUtc());
  const [slots, setSlots] = useState<TelemedicineSlot[]>([]);
  const [slot, setSlot] = useState('');
  const [reason, setReason] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<VideoConsultation | null>(null);

  useEffect(() => {
    petAPI
      .getUserPets()
      .then((list) => setPets((list ?? []).map((p) => ({ id: p.id, name: p.name }))))
      .catch(() => setPets([]));
    telemedicineAPI
      .listVets()
      .then(setVets)
      .catch(() => setError('Could not load vets offering video consultations.'));
  }, []);

  useEffect(() => {
    setSlot('');
    if (!vetId || !date) {
      setSlots([]);
      return;
    }
    let active = true;
    setLoadingSlots(true);
    telemedicineAPI
      .getSlots(vetId, date)
      .then((list) => active && setSlots(list))
      .catch(() => active && setSlots([]))
      .finally(() => active && setLoadingSlots(false));
    return () => {
      active = false;
    };
  }, [vetId, date]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!petId || !vetId || !slot) {
      setError('Choose a pet, a vet and a video slot.');
      return;
    }
    setSubmitting(true);
    try {
      const consultation = await telemedicineAPI.book({ petId, vetId, scheduledAt: slot, reason: reason.trim() || undefined });
      setBooked(consultation);
      onBooked?.(consultation);
    } catch (err) {
      setError(errorMessage(err, 'Could not book the video consultation.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (booked) {
    return (
      <div role="status" className="space-y-2 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
        <p className="font-semibold">Video consultation booked for {new Date(booked.scheduledAt).toLocaleString()}.</p>
        <p>The video call link has been emailed to you and the vet. You can also join here at the scheduled time:</p>
        <a href={booked.videoUrl} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-blue-700 underline">
          {booked.videoUrl}
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" aria-label="Book a video consultation">
      <p className="flex items-center gap-2 text-sm text-gray-600">
        <Video size={16} aria-hidden="true" /> Video-only appointment. Times are shown in your local time; slots
        come from each vet&apos;s telemedicine schedule.
      </p>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-gray-700">Pet</span>
        <select value={petId} onChange={(e) => setPetId(e.target.value)} className="w-full rounded border px-3 py-2">
          <option value="">Select a pet</option>
          {pets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-gray-700">Vet</span>
        <select value={vetId} onChange={(e) => setVetId(e.target.value)} className="w-full rounded border px-3 py-2">
          <option value="">Select a vet offering video consultations</option>
          {vets.map((v) => (
            <option key={v.id} value={v.id}>
              Dr. {v.vetName} — {v.clinicName}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-gray-700">Date (UTC)</span>
        <input type="date" value={date} min={todayUtc()} onChange={(e) => setDate(e.target.value)} className="w-full rounded border px-3 py-2" />
      </label>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium text-gray-700">Video slot</legend>
        {loadingSlots ? (
          <p className="text-gray-500">Loading slots…</p>
        ) : !vetId ? (
          <p className="text-gray-500">Choose a vet to see their video slots.</p>
        ) : slots.length === 0 ? (
          <p className="text-gray-500">No free video slots on this day.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {slots.map((s) => (
              <button
                key={s.start}
                type="button"
                aria-pressed={slot === s.start}
                onClick={() => setSlot(s.start)}
                className={`rounded border px-3 py-1 ${slot === s.start ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300'}`}
              >
                {new Date(s.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-gray-700">Reason (optional)</span>
        <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} className="w-full rounded border px-3 py-2" />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={submitting} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
        {submitting ? 'Booking…' : 'Book video consultation'}
      </button>
    </form>
  );
}
