/** Events a clinic integration can subscribe to (#1648). */
export const CLINIC_WEBHOOK_EVENTS = [
  'appointment.created',
  'appointment.cancelled',
  'medical_record.created',
  'pet.shared',
] as const;

export type ClinicWebhookEvent = (typeof CLINIC_WEBHOOK_EVENTS)[number];

/** In-process event names emitted by the domain services. */
export const ClinicDomainEvent = {
  APPOINTMENT_CREATED: 'clinic.appointment.created',
  APPOINTMENT_CANCELLED: 'clinic.appointment.cancelled',
  MEDICAL_RECORD_CREATED: 'clinic.medical_record.created',
  PET_SHARED: 'clinic.pet.shared',
} as const;

export interface AppointmentEventPayload {
  appointmentId: string;
  vetClinicId: string;
  petId: string;
  scheduledDate: Date | string;
  status: string;
  type?: string;
}

export interface MedicalRecordEventPayload {
  medicalRecordId: string;
  petId: string;
  vetId?: string | null;
  recordType: string;
  visitDate: Date | string;
}

export interface PetSharedEventPayload {
  petId: string;
  sharedWithUserId: string;
  canEdit: boolean;
}
