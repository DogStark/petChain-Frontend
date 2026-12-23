'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';

interface Appointment {
  id: string;
  title?: string;
  reason?: string;
  startTime: string;
  endTime?: string;
  status?: string;
  notes?: string;
  clinic?: {
    name?: string;
    address?: string;
    phone?: string;
  };
  pet?: {
    name?: string;
    species?: string;
    breed?: string;
  };
  vet?: {
    name?: string;
    email?: string;
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function buildIcs(appointment: Appointment): string {
  const start = new Date(appointment.startTime);
  const end = appointment.endTime
    ? new Date(appointment.endTime)
    : new Date(start.getTime() + 60 * 60 * 1000);

  const petName = appointment.pet?.name || 'Pet';
  const vetName = appointment.vet?.name || 'Veterinarian';
  const clinicName = appointment.clinic?.name || 'Clinic';
  const clinicAddress = appointment.clinic?.address || '';
  const title = appointment.title || appointment.reason || `Appointment for ${petName}`;

  const descriptionParts = [
    `Pet: ${petName}`,
    `Vet: ${vetName}`,
    clinicName ? `Clinic: ${clinicName}` : '',
    clinicAddress ? `Address: ${clinicAddress}` : '',
    appointment.notes ? `Notes: ${appointment.notes}` : '',
  ].filter(Boolean);

  const location = [clinicName, clinicAddress].filter(Boolean).join(', ');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Handsoff//Appointments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appointment.id}@handsoff`,
    `DTSTAMP:${formatIcsDate(new Date())}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    location ? `LOCATION:${escapeIcsText(location)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return lines.join('\r\n');
}

function downloadIcs(appointment: Appointment) {
  const ics = buildIcs(appointment);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `appointment-${appointment.id}.ics`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AppointmentDetailPage() {
  const params = useParams();
  const id = params?.id as string;
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);
    api
      .get(`/appointments/${id}`)
      .then((res) => {
        if (!cancelled) setAppointment(res.data);
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load appointment.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="p-6">
        <p className="text-gray-500">Loading appointment...</p>
      </div>
    );
  }

  if (error || !appointment) {
    return (
      <div className="p-6">
        <p className="text-red-600">{error || 'Appointment not found.'}</p>
        <Link href="/appointments" className="mt-4 inline-block text-blue-600 hover:underline">
          Back to appointments
        </Link>
      </div>
    );
  }

  const startDate = new Date(appointment.startTime);

  return (
    <div className="p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {appointment.title || appointment.reason || 'Appointment'}
          </h1>
          <p className="text-sm text-gray-500">
            {startDate.toLocaleString()}
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadIcs(appointment)}
          className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Add to Calendar
        </button>
      </div>

      <div className="grid gap-4 rounded-lg border border-gray-200 p-4">
        {appointment.pet?.name && (
          <div>
            <span className="font-medium">Pet: </span>
            {appointment.pet.name}
          </div>
        )}
        {appointment.vet?.name && (
          <div>
            <span className="font-medium">Vet: </span>
            {appointment.vet.name}
          </div>
        )}
        {appointment.clinic?.name && (
          <div>
            <span className="font-medium">Clinic: </span>
            {appointment.clinic.name}
          </div>
        )}
        {appointment.clinic?.address && (
          <div>
            <span className="font-medium">Address: </span>
            {appointment.clinic.address}
          </div>
        )}
        {appointment.notes && (
          <div>
            <span className="font-medium">Notes: </span>
            {appointment.notes}
          </div>
        )}
      </div>
    </div>
  );
}
