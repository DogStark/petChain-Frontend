export interface CalendarEventInput {
  title: string;
  start: Date | string;
  end?: Date | string;
  durationMinutes?: number;
  location?: string;
  description?: string;
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function formatIcsDate(date: Date): string {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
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
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  let remaining = line;
  chunks.push(remaining.slice(0, 75));
  remaining = remaining.slice(75);
  while (remaining.length > 0) {
    chunks.push(` ${remaining.slice(0, 74)}`);
    remaining = remaining.slice(74);
  }
  return chunks.join('\r\n');
}

export function buildIcsContent(event: CalendarEventInput): string {
  const start = toDate(event.start);
  const end = event.end
    ? toDate(event.end)
    : new Date(start.getTime() + (event.durationMinutes ?? 60) * 60 * 1000);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Handsoff//Appointment//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@handsoff`,
    `DTSTAMP:${formatIcsDate(new Date())}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];

  if (event.location) {
    lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  }
  if (event.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');

  return lines.map(foldLine).join('\r\n');
}

export function downloadIcsFile(filename: string, content: string): void {
  const safeName = filename.toLowerCase().endsWith('.ics') ? filename : `${filename}.ics`;
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface AppointmentCalendarData {
  title?: string;
  date: Date | string;
  endDate?: Date | string;
  durationMinutes?: number;
  clinicName?: string;
  clinicAddress?: string;
  petName?: string;
  vetName?: string;
}

export function exportAppointmentToCalendar(appointment: AppointmentCalendarData): void {
  const title = appointment.title ||
    (appointment.petName ? `Appointment for ${appointment.petName}` : 'Veterinary Appointment');

  const locationParts = [appointment.clinicName, appointment.clinicAddress].filter(Boolean);
  const descriptionParts: string[] = [];
  if (appointment.petName) descriptionParts.push(`Pet: ${appointment.petName}`);
  if (appointment.vetName) descriptionParts.push(`Vet: ${appointment.vetName}`);
  if (appointment.clinicName) descriptionParts.push(`Clinic: ${appointment.clinicName}`);
  if (appointment.clinicAddress) descriptionParts.push(`Address: ${appointment.clinicAddress}`);

  const content = buildIcsContent({
    title,
    start: appointment.date,
    end: appointment.endDate,
    durationMinutes: appointment.durationMinutes,
    location: locationParts.join(', '),
    description: descriptionParts.join('\n'),
  });

  const datePart = toDate(appointment.date).toISOString().slice(0, 10);
  const slug = (appointment.petName || 'appointment')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  downloadIcsFile(`${slug || 'appointment'}-${datePart}.ics`, content);
}
