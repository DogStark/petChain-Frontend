export interface Appointment {
  id: string;
  title?: string;
  date: string;
  time?: string;
  startTime?: string;
  endTime?: string;
  clinicName?: string;
  clinicAddress?: string;
  petName?: string;
  vetName?: string;
  notes?: string;
}

export interface CalendarEventData {
  title: string;
  start: Date;
  end: Date;
  location?: string;
  description?: string;
}
