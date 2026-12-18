export type AppointmentType =
  | 'Checkup'
  | 'Emergency'
  | 'Surgery'
  | 'Vaccination'
  | 'Dental'
  | 'Consultation';
export type AppointmentStatus = 'Scheduled' | 'Completed' | 'Cancelled' | 'No-Show';

/** Maximum number of characters allowed in an appointment notes field. */
export const APPOINTMENT_NOTES_MAX_LENGTH = 500;

export interface Appointment {
  id: string;
  petId: string;
  vetId: string;
  appointmentType: AppointmentType;
  scheduledAt: string; // ISO string
  duration: number; // in minutes
  status: AppointmentStatus;
  notes?: string;
  reminderSent: boolean;
  isRecurring?: boolean;
  recurrencePattern?: string;
  createdAt: string;
  updatedAt: string;
}

/** Private notes a pet owner can attach when booking an appointment. */
export interface AppointmentNotes {
  notes: string;
}

export interface Vet {
  id: string;
  name: string;
  specialty: string[];
  avatar?: string;
}

export interface Availability {
  vetId: string;
  dayOfWeek: number; // 0-6
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isActive: boolean;
}

export interface WaitlistEntry {
  id: string;
  petId: string;
  preferredType: AppointmentType;
  preferredVetId?: string;
  createdAt: string;
}

/** Tab selector for the pet profile appointment history panel. */
export type AppointmentHistoryTab = 'upcoming' | 'past';

/** A single appointment row rendered in the pet profile history list. */
export interface AppointmentHistoryEntry {
  appointment: Appointment;
  petName: string;
  vetName: string;
}

/** Paginated payload backing the pet profile appointment history list. */
export interface AppointmentHistoryPage {
  entries: AppointmentHistoryEntry[];
  total: number;
  page: number;
  limit: number;
}

/** Route to the appointment detail page for a given appointment id. */
export function getAppointmentDetailHref(appointmentId: string): string {
  return `/appointments/${encodeURIComponent(appointmentId)}`;
}
