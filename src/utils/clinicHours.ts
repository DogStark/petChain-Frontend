import type { OperatingHours } from "@/types/clinic";

export interface ClinicOpenStatus {
  isOpen: boolean;
  label: string;
}

const days: OperatingHours["day"][] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function getTodayHours(
  hours: OperatingHours[],
  now = new Date()
): OperatingHours | undefined {
  return hours.find((entry) => entry.day === days[now.getDay()]);
}

/**
 * Formats an HH:mm value with the user's locale (e.g. "9:00 AM" or "09:00").
 * Falls back to the raw value when it is not a valid time.
 */
export function formatClinicTime(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return hhmm;
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2000, 0, 1, hours, minutes));
}

/** Today's hours as display text, e.g. "9:00 AM – 5:00 PM". */
export function formatTodayHours(todayHours: OperatingHours | undefined): string {
  if (!todayHours) return "Hours not available";
  if (todayHours.isClosed) return "Closed today";
  return `${formatClinicTime(todayHours.open)} – ${formatClinicTime(todayHours.close)}`;
}

export function getClinicOpenStatus(
  hours: OperatingHours[],
  now = new Date()
): ClinicOpenStatus {
  const todayHours = getTodayHours(hours, now);

  if (!todayHours) {
    return { isOpen: false, label: "Hours not available" };
  }

  if (todayHours.isClosed) {
    return { isOpen: false, label: "Closed today" };
  }

  const [openH, openM] = todayHours.open.split(":").map(Number);
  const [closeH, closeM] = todayHours.close.split(":").map(Number);
  const openMinutes = openH * 60 + openM;
  const closeMinutes = closeH * 60 + closeM;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (nowMinutes >= openMinutes && nowMinutes < closeMinutes) {
    return { isOpen: true, label: `Open · Closes ${todayHours.close}` };
  }
  if (nowMinutes < openMinutes) {
    return { isOpen: false, label: `Opens ${todayHours.open}` };
  }
  return { isOpen: false, label: "Closed now" };
}
