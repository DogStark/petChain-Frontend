import React, { useCallback } from 'react';

export interface AppointmentCalendarData {
  title?: string;
  startDateTime: string | Date;
  endDateTime?: string | Date;
  clinicName?: string;
  clinicAddress?: string;
  petName?: string;
  vetName?: string;
  description?: string;
  location?: string;
}

interface AddToCalendarButtonProps {
  appointment: AppointmentCalendarData;
  className?: string;
  label?: string;
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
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

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function foldLine(line: string): string {
  const maxLength = 75;
  if (line.length <= maxLength) return line;
  const chunks: string[] = [];
  let remaining = line;
  chunks.push(remaining.slice(0, maxLength));
  remaining = remaining.slice(maxLength);
  while (remaining.length > 0) {
    chunks.push(' ' + remaining.slice(0, maxLength - 1));
    remaining = remaining.slice(maxLength - 1);
  }
  return chunks.join('\r\n');
}

export function buildIcsContent(appointment: AppointmentCalendarData): string {
  const start = toDate(appointment.startDateTime);
  const end = appointment.endDateTime
    ? toDate(appointment.endDateTime)
    : new Date(start.getTime() + 60 * 60 * 1000);

  const summary =
    appointment.title ||
    (appointment.petName
      ? `Appointment for ${appointment.petName}`
      : 'Veterinary Appointment');

  const locationParts = [appointment.clinicName, appointment.clinicAddress].filter(
    Boolean
  ) as string[];
  const location = appointment.location || locationParts.join(', ');

  const descriptionParts: string[] = [];
  if (appointment.petName) descriptionParts.push(`Pet: ${appointment.petName}`);
  if (appointment.vetName) descriptionParts.push(`Vet: ${appointment.vetName}`);
  if (appointment.clinicName)
    descriptionParts.push(`Clinic: ${appointment.clinicName}`);
  if (appointment.clinicAddress)
    descriptionParts.push(`Address: ${appointment.clinicAddress}`);
  if (appointment.description) descriptionParts.push(appointment.description);

  const uid = `appointment-${start.getTime()}-${Math.random()
    .toString(36)
    .slice(2, 10)}@handsoff`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Handsoff//Appointments//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsDate(new Date())}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    location ? `LOCATION:${escapeIcsText(location)}` : '',
    descriptionParts.length
      ? `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`
      : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return lines.map(foldLine).join('\r\n') + '\r\n';
}

const AddToCalendarButton: React.FC<AddToCalendarButtonProps> = ({
  appointment,
  className,
  label = 'Add to Calendar',
}) => {
  const handleClick = useCallback(() => {
    const icsContent = buildIcsContent(appointment);
    const blob = new Blob([icsContent], {
      type: 'text/calendar;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'appointment.ics';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [appointment]);

  return (
    <button
      type="button"
      onClick={handleClick}
      className={
        className ||
        'inline-flex items-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500'
      }
      aria-label={label}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        className="h-4 w-4"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <line x1="12" y1="14" x2="12" y2="18" />
        <line x1="10" y1="16" x2="14" y2="16" />
      </svg>
      {label}
    </button>
  );
};

export default AddToCalendarButton;
